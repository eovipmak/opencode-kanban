
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function tomlString(toml, key) {
  const match = toml.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"\\s*$`, "m"));
  return match ? match[1] : undefined;
}

test("root package.json, plugin/package.json, plugin/plugin.toml and package-lock share one version", () => {
  const rootPkg = JSON.parse(read("package.json"));
  const pluginPkg = JSON.parse(read("plugin/package.json"));
  const lock = JSON.parse(read("package-lock.json"));
  const toml = read("plugin/plugin.toml");

  assert.match(rootPkg.version, /^[0-9]+\.[0-9]+\.[0-9]+$/, "package.json version is X.Y.Z");
  assert.equal(pluginPkg.version, rootPkg.version, "plugin/package.json version matches package.json");
  assert.equal(tomlString(toml, "version"), rootPkg.version, "plugin/plugin.toml version matches package.json");
  assert.equal(lock.version, rootPkg.version, "package-lock.json version matches package.json");
  assert.equal(lock.packages[""].version, rootPkg.version, "package-lock.json root package version matches package.json");
});

test("plugin/plugin.toml declares entry, id, capability and stores", () => {
  const toml = read("plugin/plugin.toml");

  assert.equal(tomlString(toml, "id"), "opencode-kanban");
  assert.equal(tomlString(toml, "entry"), "init.ts");
  assert.equal(tomlString(toml, "contract"), "1.22");

  const capLine = toml.match(/^\s*capabilities\s*=\s*\[([^\]]*)\]\s*$/m);
  assert.ok(capLine, "plugin.toml must declare capabilities");
  const capabilities = [...capLine[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(capabilities, ["server-write"]);

  const storeBlocks = toml.split(/^\s*\[\[stores\]\]\s*$/m).slice(1);
  assert.ok(storeBlocks.length >= 2, "plugin.toml must declare [[stores]] entries for tasks and prefs");
  const storeNames = storeBlocks.map((block) => {
    const match = block.match(/^\s*name\s*=\s*"([^"]+)"/m);
    return match ? match[1] : undefined;
  });
  assert.deepEqual(storeNames.filter(Boolean).sort(), ["prefs", "tasks"]);
});

test("install.ps1 is ASCII-only", () => {
  const buf = fs.readFileSync(path.join(ROOT, "install.ps1"));
  assert.ok(buf.length > 0, "install.ps1 must not be empty");

  const bad = [];
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] >= 128) bad.push(i);
  }
  if (bad.length) {
    const first = bad[0];
    const line = buf.subarray(0, first).toString("latin1").split("\n").length;
    assert.fail(
      `install.ps1 contains ${bad.length} non-ASCII byte(s); first is 0x${buf[first].toString(16)} at offset ${first} (line ${line})`,
    );
  }
});
