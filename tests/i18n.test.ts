
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const EN_PATH = path.join(ROOT, "plugin", "locales", "en.json");
const VI_PATH = path.join(ROOT, "plugin", "locales", "vi.json");
const PLUGIN_DIR = path.join(ROOT, "plugin");

const en = JSON.parse(fs.readFileSync(EN_PATH, "utf8"));
const vi = JSON.parse(fs.readFileSync(VI_PATH, "utf8"));

function runtimeFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "locales" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...runtimeFiles(full));
    else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".js"))) out.push(full);
  }
  return out.sort();
}

const runtimeSources = runtimeFiles(PLUGIN_DIR).map((file) => fs.readFileSync(file, "utf8"));
const initSource = fs.readFileSync(path.join(PLUGIN_DIR, "init.ts"), "utf8");
const allRuntimeSource = runtimeSources.join("\n");

const enKeys = Object.keys(en);
const viKeys = Object.keys(vi);

function literalTranslationKeys(source) {
  const keys = new Set();
  for (const match of source.matchAll(/\b(?:tr|t)\(\s*"([^"]+)"/g)) keys.add(match[1]);
  return keys;
}

/**
 * Keys the plugin passes around as data instead of calling tr("key") directly:
 * `helpKey: "action.runTask"` is resolved with tr(quick.helpKey), and settings descriptors
 * store their label/hint keys as data for the settings modal.
 */
function dataKeyLiterals(source) {
  const keys = new Set();
  for (const line of source.split(/\r?\n/)) {
    if (!/\b(?:helpKey|labelKey|hintKey|offKey|unitKey)\s*:/.test(line)) continue;
    for (const match of line.matchAll(/"([^"]+)"/g)) keys.add(match[1]);
  }
  return keys;
}

function placeholders(value) {
  const names = new Set();
  for (const match of String(value).matchAll(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g)) names.add(match[1]);
  return [...names].sort();
}

const literalKeys = literalTranslationKeys(allRuntimeSource);
const helpKeys = dataKeyLiterals(allRuntimeSource);
const referenced = new Set([...literalKeys, ...helpKeys]);

function isPluralVariant(key) {
  return /\.(one|other)$/.test(key);
}

test("en.json and vi.json expose identical key sets (212 keys each)", (t) => {
  t.diagnostic(`en: ${enKeys.length} keys, vi: ${viKeys.length} keys`);
  assert.equal(enKeys.length, viKeys.length, "en and vi must have the same number of keys");
  assert.deepEqual([...enKeys].sort(), [...viKeys].sort(), "en and vi key sets differ");
  assert.equal(enKeys.length, 212, "expected 212 catalog keys per locale");
});

test("every catalog value is a non-empty string", () => {
  for (const [name, catalog] of [
    ["en", en],
    ["vi", vi],
  ]) {
    for (const key of Object.keys(catalog)) {
      const value = catalog[key];
      assert.equal(typeof value, "string", `${name}: ${key} must be a string`);
      assert.ok(value.trim().length > 0, `${name}: ${key} must not be empty`);
    }
  }
});

test("placeholder sets match between en and vi for every key", () => {
  const mismatches = [];
  for (const key of [...enKeys].sort()) {
    const a = placeholders(en[key]);
    const b = placeholders(vi[key]);
    if (JSON.stringify(a) !== JSON.stringify(b)) mismatches.push({ key, en: a, vi: b });
  }
  assert.deepEqual(mismatches, [], "placeholder mismatch between en and vi");
});

test("every literal tr()/t() key in the plugin runtime exists in both catalogs", () => {
  assert.ok(literalKeys.size > 50, `expected many literal keys, found ${literalKeys.size}`);
  // columnDefs / serverStateLabel use the `t` callback with literal keys, the scan must catch them
  assert.equal(literalKeys.has("column.todo"), true);
  assert.equal(literalKeys.has("column.done.empty"), true);
  assert.equal(literalKeys.has("server.state.starting"), true);
  assert.equal(literalKeys.has("server.state.unhealthy"), true);

  const missingEn = [...literalKeys].filter((key) => !Object.prototype.hasOwnProperty.call(en, key)).sort();
  const missingVi = [...literalKeys].filter((key) => !Object.prototype.hasOwnProperty.call(vi, key)).sort();
  assert.deepEqual(missingEn, [], "literal keys missing from en.json");
  assert.deepEqual(missingVi, [], "literal keys missing from vi.json");
});

test("dynamic key literals (helpKey/settings) exist in both catalogs", () => {
  // quickTaskAction builds the key dynamically: tr(quick.helpKey)
  assert.ok(allRuntimeSource.includes("tr(quick.helpKey)"), "expected dynamic tr(quick.helpKey) usage");
  assert.ok(helpKeys.size >= 8, `expected at least 8 data key literals, found ${helpKeys.size}`);
  const missingEn = [...helpKeys].filter((key) => !Object.prototype.hasOwnProperty.call(en, key)).sort();
  const missingVi = [...helpKeys].filter((key) => !Object.prototype.hasOwnProperty.call(vi, key)).sort();
  assert.deepEqual(missingEn, [], "data key literals missing from en.json");
  assert.deepEqual(missingVi, [], "data key literals missing from vi.json");
});

test("no catalog key is unreferenced (plural variants counted via their base key)", () => {
  const unreferenced = [];
  for (const key of [...enKeys].sort()) {
    if (referenced.has(key)) continue;
    if (isPluralVariant(key)) {
      const base = key.replace(/\.(one|other)$/, "");
      if (referenced.has(base)) continue;
    }
    unreferenced.push(key);
  }
  assert.deepEqual(unreferenced, [], "catalog keys that the plugin runtime never references");
});

test("every plural .one/.other variant has a referenced base key", () => {
  const variants = enKeys.filter(isPluralVariant);
  assert.ok(variants.length >= 6, `expected plural variants, found ${variants.length}`);
  for (const key of variants) {
    const base = key.replace(/\.(one|other)$/, "");
    assert.ok(
      Object.prototype.hasOwnProperty.call(en, base),
      `plural variant ${key} has no base key ${base}`,
    );
    assert.equal(referenced.has(base), true, `plural variant ${key} has an unreferenced base key ${base}`);
  }
});

test("new compose field labels exist with expected values in both catalogs", () => {
  const expected = {
    "compose.promptLabel": "Prompt",
    "compose.projectLabel": "Project",
    "compose.modelLabel": "Model",
    "compose.effortLabel": "Effort",
  };
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(en[key], value, `en.${key}`);
    assert.equal(vi[key], value, `vi.${key}`);
    assert.equal(literalKeys.has(key), true, `${key} should be referenced by the plugin runtime`);
  }
});

test("server.localSearchExtra exists in both catalogs", () => {
  for (const [name, catalog] of [
    ["en", en],
    ["vi", vi],
  ]) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(catalog, "server.localSearchExtra"),
      true,
      `${name}.server.localSearchExtra should exist`,
    );
    assert.equal(typeof catalog["server.localSearchExtra"], "string");
    assert.ok(catalog["server.localSearchExtra"].trim().length > 0);
  }
  assert.equal(literalKeys.has("server.localSearchExtra"), true);
});
