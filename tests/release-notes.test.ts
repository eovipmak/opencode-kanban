
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const SCRIPT = path.join(ROOT, "scripts", "release-notes.mjs");

function run(...args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: "utf8" });
}

function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2];
}

test("release-notes prints one CHANGELOG section without its heading or the next section", () => {
  const result = run("1.7.2");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Tech-debt cleanup release:/);
  assert.match(result.stdout, /^### Fixed$/m);
  assert.match(result.stdout, /^### Tooling$/m);
  assert.doesNotMatch(result.stdout, /^## \[/m);
  assert.doesNotMatch(result.stdout, /## \[1\.7\.1\]/);
  assert.equal(result.stdout.endsWith("\n"), true);
});

test("release-notes handles the last CHANGELOG section through end of file", () => {
  const result = run("1.3.1");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Full UI redesign/);
  assert.match(result.stdout, /Home Kanban card\./);
  assert.doesNotMatch(result.stdout, /^## \[/m);
});

test("release-notes --list prints every CHANGELOG version once, oldest first", () => {
  const result = run("--list");
  assert.equal(result.status, 0, result.stderr);
  const changelog = fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8");
  const headings = [...changelog.matchAll(/^## \[([0-9]+\.[0-9]+\.[0-9]+)\]/gm)].map((m) => m[1]);
  const expected = [...headings].sort(compareVersions);
  assert.deepEqual(result.stdout.trim().split(/\r?\n/), expected);
  assert.equal(expected.at(-1), JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version);
});

test("release-notes fails for a missing version or invalid arguments", () => {
  const missing = run("9.9.9");
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /no section for version 9\.9\.9/);

  const bad = run("v1.7.2");
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /Usage:/);

  const none = run();
  assert.equal(none.status, 2);
});
