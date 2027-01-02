const { test, describe } = require("node:test");
const assert = require("node:assert/strict");

const core = require("../plugin/lib/core.js");
const models = require("../plugin/lib/models.js");
const prefsLib = require("../plugin/lib/prefs.js");
const settings = require("../plugin/lib/settings.js");
const tasksLib = require("../plugin/lib/tasks.js");
const format = require("../plugin/lib/format.js");
const { createHttp } = require("../plugin/lib/http.js");
const { createSessionApi } = require("../plugin/lib/session-api.js");
const { createCatalogApi } = require("../plugin/lib/catalog-api.js");

describe("core facade", () => {
  test("keeps the original public helper export surface", () => {
    assert.deepEqual(Object.keys(core).sort(), [
      "appendToQueue",
      "canonicalPath",
      "compareQueued",
      "compareTasksInColumn",
      "deriveTitle",
      "fold",
      "hasBusyConflict",
      "homeTaskOrder",
      "initialOf",
      "isWindowsDrivePath",
      "isWindowsStylePath",
      "leafName",
      "modelCacheKey",
      "modelKeyOf",
      "moveQueuedTask",
      "normalizeModels",
      "normalizeQueued",
      "parseApiLocation",
      "pathRoot",
      "pathsOverlap",
      "previewText",
      "projectKeyOf",
      "samePath",
      "snapshotModel",
      "variantLabel",
    ]);
  });
});

describe("model selection helpers", () => {
  const project = { server: "local", id: "proj-1", key: "local\nproj-1", path: "/work/a", name: "Alpha", updatedAt: 1 };
  const state = {
    loading: false,
    loaded: true,
    error: "",
    defaultKey: "p::default",
    models: [
      { key: "p::first" },
      { key: "p::saved" },
      { key: "p::default" },
    ],
  };

  test("pickModelKey prefers explicit key, then saved project key, legacy local id, default and first model", () => {
    const prefs = { lastModelByProject: {} };
    assert.equal(models.pickModelKey(project, state, "p::first", prefs), "p::first");
    assert.equal(models.pickModelKey(project, state, "p::missing", prefs), "p::default");

    const savedPrefs = { lastModelByProject: { "local\nproj-1": "p::saved" } };
    assert.equal(models.pickModelKey(project, state, "", savedPrefs), "p::saved");

    const legacyPrefs = { lastModelByProject: { "proj-1": "p::saved" } };
    assert.equal(models.pickModelKey(project, state, "", legacyPrefs), "p::saved");
    const remote = { ...project, server: "ssh:box", key: "ssh:box\nproj-1" };
    assert.equal(models.pickModelKey(remote, state, "", legacyPrefs), "p::default");

    const emptyDefault = { ...state, defaultKey: "" };
    assert.equal(models.pickModelKey(project, emptyDefault, "", prefs), "p::first");
    assert.equal(models.pickModelKey(project, { ...state, models: [] }, "", prefs), "");
  });

  test("pickVariantFor respects explicit choice, saved choice, validity and defaultVariant", () => {
    const model = {
      key: "p::m",
      variants: [{ id: "low" }, { id: "high" }],
      defaultVariant: "high",
    };
    assert.equal(models.pickVariantFor(undefined, "high"), "");
    assert.equal(models.pickVariantFor(model, "", { "p::m": "low" }), "");
    assert.equal(models.pickVariantFor(model, "low", { "p::m": "high" }), "low");
    assert.equal(models.pickVariantFor(model, undefined, { "p::m": "low" }), "low");
    assert.equal(models.pickVariantFor(model, "bogus", { "p::m": "bogus" }), "high");
    assert.equal(models.pickVariantFor(model, undefined, {}), "high");
  });
});

describe("prefs and settings helpers", () => {
  test("normalizePrefs applies defaults and rejects invalid settings values", () => {
    assert.deepEqual(prefsLib.normalizePrefs(undefined), {
      lastProjectID: "",
      lastProjectServer: "local",
      lastModelByProject: {},
      lastVariantByModel: {},
      autoRetryLimit: 0,
      timeoutMinutes: 0,
    });
    assert.deepEqual(
      prefsLib.normalizePrefs({
        lastProjectID: "p1",
        lastProjectServer: "",
        lastModelByProject: { a: "b" },
        lastVariantByModel: null,
        autoRetryLimit: 2,
        timeoutMinutes: 15,
      }),
      {
        lastProjectID: "p1",
        lastProjectServer: "local",
        lastModelByProject: { a: "b" },
        lastVariantByModel: {},
        autoRetryLimit: 2,
        timeoutMinutes: 15,
      },
    );
    const invalid = prefsLib.normalizePrefs({ autoRetryLimit: 9, timeoutMinutes: "5" });
    assert.equal(invalid.autoRetryLimit, 0);
    assert.equal(invalid.timeoutMinutes, 0);
  });

  test("patch and saved selection helpers keep unrelated prefs intact", () => {
    const current = prefsLib.normalizePrefs({
      lastProjectID: "old",
      lastModelByProject: { "local\nold": "x::y" },
      lastVariantByModel: { "x::y": "low" },
    });
    const patched = prefsLib.applyPrefsPatch(current, { autoRetryLimit: 3 });
    assert.equal(patched.autoRetryLimit, 3);
    assert.equal(patched.lastProjectID, "old");

    const project = { id: "p1", server: "ssh:box", key: "ssh:box\np1" };
    const saved = prefsLib.prefsWithSavedSelection(patched, project, "openai::gpt-5", "high");
    assert.equal(saved.lastProjectID, "p1");
    assert.equal(saved.lastProjectServer, "ssh:box");
    assert.equal(saved.lastModelByProject["ssh:box\np1"], "openai::gpt-5");
    assert.equal(saved.lastModelByProject["local\nold"], "x::y");
    assert.equal(saved.lastVariantByModel["openai::gpt-5"], "high");
    assert.equal(saved.lastVariantByModel["x::y"], "low");
  });

  test("settings descriptors validate values and build option labels", () => {
    const retry = settings.SETTINGS.find((item) => item.key === "autoRetryLimit");
    const timeout = settings.SETTINGS.find((item) => item.key === "timeoutMinutes");
    assert.ok(retry && timeout);
    assert.equal(settings.sanitizeSettingValue(retry, 2), 2);
    assert.equal(settings.sanitizeSettingValue(retry, 5), 0);
    assert.equal(settings.sanitizeSettingValue(timeout, 30), 30);
    assert.equal(settings.sanitizeSettingValue(timeout, "30"), 0);
    const tr = (key, args) => (args ? `${key}:${args.count}` : key);
    assert.equal(settings.settingOptionLabel(retry, 0, tr), "settings.retryOff");
    assert.equal(settings.settingOptionLabel(retry, 2, tr), "2");
    assert.equal(settings.settingOptionLabel(timeout, 0, tr), "settings.timeoutOff");
    assert.equal(settings.settingOptionLabel(timeout, 15, tr), "settings.timeoutMinutes:15");
  });
});

describe("queued start planning", () => {
  const task = (over) => ({ id: "t", status: "queued", directory: "/work/app", server: "local", ...over });
  const serverOf = (item) => item.server || "local";

  test("skips non-ready servers, busy conflicts and duplicate planned directories", () => {
    const list = [
      task({ id: "a", server: "ssh:box" }),
      task({ id: "b", directory: "/work/app" }),
      task({ id: "c", directory: "/work/app/sub" }),
      task({ id: "d", directory: "/work/other" }),
      task({ id: "e", directory: "/work/app", server: "ssh:other" }),
    ];
    const ready = new Set(["local", "ssh:other"]);
    const starts = tasksLib.planQueuedStarts(
      list,
      new Set(),
      (key) => ready.has(key),
      serverOf,
    );
    assert.deepEqual(starts, ["b", "d", "e"]);

    const busyStarts = tasksLib.planQueuedStarts(
      [task({ id: "a", directory: "/work/app" }), task({ id: "b", directory: "/work/app/sub" })],
      new Set(["active"]),
      () => true,
      serverOf,
    );
    assert.deepEqual(busyStarts, ["a"]);
  });

  test("honors tasks in the starting set as busy", () => {
    const list = [
      { id: "active", status: "todo", directory: "/work/app", server: "local" },
      task({ id: "queued", directory: "/work/app/sub" }),
    ];
    assert.deepEqual(
      tasksLib.planQueuedStarts(list, new Set(["active"]), () => true, serverOf),
      [],
    );
  });
});

describe("format helpers", () => {
  test("errorText reads JSON error fields and falls back to raw text and status", () => {
    assert.equal(format.errorText({ error: "boom" }), "boom");
    assert.equal(format.errorText({ ok: false, status: 400, text: JSON.stringify({ error: "bad request" }) }), "bad request");
    assert.equal(
      format.errorText({ ok: false, status: 400, text: JSON.stringify({ data: { message: { code: 12 } } }) }),
      '{"code":12}',
    );
    assert.equal(format.errorText({ ok: false, status: 500, text: "plain failure" }), "plain failure");
    assert.equal(format.errorText({ ok: false, status: 503, text: "" }), "HTTP 503");
    const long = format.errorText({ ok: false, status: 500, text: "x".repeat(300) });
    assert.equal(long.length, 240);
    assert.equal(long.endsWith("..."), true);
  });

  test("serverStateLabel maps server state and health to localized labels", () => {
    const t = (key) => key;
    assert.equal(format.serverStateLabel("starting", undefined, t), "server.state.starting");
    assert.equal(format.serverStateLabel("auth", undefined, t), "server.state.auth");
    assert.equal(format.serverStateLabel("incompatible", undefined, t), "server.state.incompatible");
    assert.equal(format.serverStateLabel("failed", undefined, t), "server.state.failed");
    assert.equal(format.serverStateLabel("stopped", undefined, t), "server.state.stopped");
    assert.equal(format.serverStateLabel("ready", undefined, t), "");
    assert.equal(format.serverStateLabel("ready", { healthy: true, incompatible: true, checking: false }, t), "server.state.incompatible");
    assert.equal(format.serverStateLabel("ready", { healthy: true, incompatible: false, checking: true }, t), "server.state.checking");
    assert.equal(format.serverStateLabel("ready", { healthy: false, incompatible: false, checking: false }, t), "server.state.unhealthy");
  });
});

describe("HTTP and API helpers", () => {
  function makeStubServer() {
    const calls = [];
    const server = {
      EncodeUri: (value) => encodeURIComponent(String(value)),
      RequestAsync: (method, url, body, opts) => {
        calls.push({ method, url, body, opts });
        return Promise.resolve({ ok: true, status: 200, json: {} });
      },
    };
    return { server, calls };
  }

  test("http helper encodes values and builds session/location/model URLs", () => {
    const { server, calls } = makeStubServer();
    const http = createHttp(server);
    assert.equal(http.encode("a b/c"), "a%20b%2Fc");
    assert.equal(http.sessionPath("s 1", "/prompt"), "/api/session/s%201/prompt");
    assert.equal(http.locationUrl("C:/work/a"), "/api/location?location%5Bdirectory%5D=C%3A%2Fwork%2Fa");
    assert.equal(http.modelListUrl("C:/work/a"), "/api/model?location%5Bdirectory%5D=C%3A%2Fwork%2Fa");
    assert.equal(http.modelDefaultUrl("C:/work/a"), "/api/model/default?location%5Bdirectory%5D=C%3A%2Fwork%2Fa");
    assert.equal(http.modelListUrl(undefined), "/api/model");
    assert.equal(http.modelDefaultUrl(undefined), "/api/model/default");
    http.get("/api/project", "ssh:box");
    assert.deepEqual(calls[0], { method: "GET", url: "/api/project", body: undefined, opts: { server: "ssh:box" } });
  });

  test("session API uses the expected methods, URLs, bodies and server option", async () => {
    const { server, calls } = makeStubServer();
    const api = createSessionApi(createHttp(server));
    const model = { id: "gpt-5", providerID: "openai", variant: "high" };
    await api.createSession("ssh:box", { title: "Task 1", model, directory: "/work/a" });
    await api.sendPrompt("ssh:box", "s/1", "do it");
    await api.interruptSession("ssh:box", "s/1");
    await api.readSession("ssh:box", "s/1");
    assert.deepEqual(calls, [
      {
        method: "POST",
        url: "/api/session",
        body: { title: "Task 1", model, location: { directory: "/work/a" } },
        opts: { server: "ssh:box" },
      },
      {
        method: "POST",
        url: "/api/session/s%2F1/prompt",
        body: { text: "do it", delivery: "queue" },
        opts: { server: "ssh:box" },
      },
      { method: "POST", url: "/api/session/s%2F1/interrupt", body: undefined, opts: { server: "ssh:box" } },
      { method: "GET", url: "/api/session/s%2F1", body: undefined, opts: { server: "ssh:box" } },
    ]);
  });

  test("catalog API hits project, location and model endpoints", async () => {
    const { server, calls } = makeStubServer();
    const api = createCatalogApi(createHttp(server));
    await api.fetchProjects("local");
    await api.registerLocation("local", "/work/a");
    await api.fetchModels("local", "/work/a");
    await api.fetchDefaultModel("local", "/work/a");
    await api.fetchAllModels("local");
    await api.fetchGlobalDefaultModel("local");
    assert.deepEqual(
      calls.map((call) => call.url),
      [
        "/api/project",
        "/api/location?location%5Bdirectory%5D=%2Fwork%2Fa",
        "/api/model?location%5Bdirectory%5D=%2Fwork%2Fa",
        "/api/model/default?location%5Bdirectory%5D=%2Fwork%2Fa",
        "/api/model",
        "/api/model/default",
      ],
    );
    assert.equal(calls.every((call) => call.opts.server === "local"), true);
  });
});
