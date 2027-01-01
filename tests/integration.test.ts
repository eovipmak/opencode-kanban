// Loads the real plugin/init.ts against a simulated host so regressions are caught at the
// UI-handler and host-service boundary without needing OpenCode Desktop running.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { registerHooks } = require("node:module");

const ROOT = path.resolve(__dirname, "..");
const INIT_PATH = path.join(ROOT, "plugin", "init.ts");
const CORE_PATH = path.join(ROOT, "plugin", "lib", "core.js");
const EN = JSON.parse(fs.readFileSync(path.join(ROOT, "plugin", "locales", "en.json"), "utf8"));
const VI = JSON.parse(fs.readFileSync(path.join(ROOT, "plugin", "locales", "vi.json"), "utf8"));
const core = require(CORE_PATH);


function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function collectChildNodes(value, out) {
  if (Array.isArray(value)) {
    for (const item of value) collectChildNodes(item, out);
    return;
  }
  if (value === null || value === undefined || typeof value === "boolean") return;
  if (isPlainObject(value) && typeof value.type === "string" && isPlainObject(value.props) && Array.isArray(value.children)) {
    out.push(value);
  }
}

function makeUiNode(type, args) {
  if (type === "text") {
    const content = typeof args[0] === "string" || typeof args[0] === "number" ? String(args[0]) : "";
    const props = isPlainObject(args[1]) ? args[1] : {};
    return { type: "text", props, children: [], text: content };
  }
  let props = {};
  let rest = args;
  if (isPlainObject(args[0])) {
    props = args[0];
    rest = args.slice(1);
  }
  const children = [];
  for (const item of rest) collectChildNodes(item, children);
  const node = { type, props, children };
  if (type === "virtualList" && typeof props.renderRow === "function") {
    const count = Number.isFinite(props.count) ? props.count : 0;
    for (let i = 0; i < count; i++) collectChildNodes(props.renderRow(i), children);
  }
  return node;
}

globalThis.__kanbanMakeNode = makeUiNode;

const PLUGIN_STUB_SOURCE = `
  module.exports = {
    defineWindow(setup) {
      globalThis.__kanbanSetup = setup;
      return { setup };
    },
  };
  `;

const UI_STUB_SOURCE = `
  module.exports = new Proxy({}, {
    get(_target, name) {
      return (...args) => globalThis.__kanbanMakeNode(String(name), args);
    },
  });
  `;

// Tree helpers

function walkTree(node, visit) {
  if (!node || typeof node !== "object") return;
  visit(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) walkTree(child, visit);
  }
}

function allNodes(tree, predicate) {
  const out = [];
  walkTree(tree, (node) => {
    if (predicate(node)) out.push(node);
  });
  return out;
}

function findNode(tree, predicate) {
  let found = null;
  walkTree(tree, (node) => {
    if (!found && predicate(node)) found = node;
  });
  return found;
}

function nodeByKey(tree, key, type) {
  return findNode(tree, (node) => node.props && node.props.key === key && (!type || node.type === type));
}

function collectTexts(tree) {
  const out = [];
  walkTree(tree, (node) => {
    if (node.type === "text") out.push(node.text);
  });
  return out;
}

function press(node) {
  assert.ok(node, "press(): expected a node");
  const handler = node.props && node.props.onPress;
  assert.equal(
    typeof handler,
    "function",
    `press(): node key=${node.props && node.props.key} has no onPress handler`,
  );
  return handler({ kind: "press", key: node.props.key });
}

// Signals

function createSignal(errors) {
  let version = 0;
  const subscribers = new Set();
  const onceSubscribers = new Set();
  const waiters = [];
  const report = (err) => {
    errors.push(err);
  };

  const fire = (...args) => {
    version++;
    for (const cb of [...subscribers]) {
      if (!subscribers.has(cb)) continue;
      try {
        const result = cb(...args);
        if (result && typeof result.then === "function") result.then(undefined, report);
      } catch (err) {
        report(err);
      }
    }
    for (const cb of [...onceSubscribers]) {
      if (!onceSubscribers.has(cb)) continue;
      onceSubscribers.delete(cb);
      try {
        cb(...args);
      } catch (err) {
        report(err);
      }
    }
    for (const resolve of waiters.splice(0)) resolve(args.length <= 1 ? args[0] : args);
  };

  const connect = (cb) => {
    if (typeof cb !== "function") throw new TypeError("Connect expects a function");
    subscribers.add(cb);
    return {
      get Connected() {
        return subscribers.has(cb);
      },
      Disconnect() {
        subscribers.delete(cb);
      },
    };
  };

  const once = (cb) => {
    if (typeof cb !== "function") throw new TypeError("Once expects a function");
    onceSubscribers.add(cb);
    return {
      get Connected() {
        return onceSubscribers.has(cb);
      },
      Disconnect() {
        onceSubscribers.delete(cb);
      },
    };
  };

  const wait = () => new Promise((resolve) => waiters.push(resolve));
  const signal = { Connect: connect, Once: once, Wait: wait, Fire: fire, Version: () => version };

  return {
    signal,
    fire,
    version: () => version,
    subscriberCount: () => subscribers.size,
    clear: () => {
      subscribers.clear();
      onceSubscribers.clear();
    },
  };
}

function publicSignal(record) {
  return { Connect: record.signal.Connect, Once: record.signal.Once, Wait: record.signal.Wait };
}

// Defaults

const DEFAULT_PROJECTS = [
  { id: "proj-1", name: "Alpha", canonical: "C:/work/alpha", updatedAt: 200 },
  { id: "proj-2", name: "Beta", canonical: "C:/work/beta", updatedAt: 100 },
];

const DEFAULT_MODELS = [
  {
    providerID: "openai",
    modelID: "gpt-5",
    name: "GPT-5",
    type: "chat",
    variants: [{ id: "low" }, { id: "high" }],
    experimental: { defaultVariant: "high" },
  },
  {
    providerID: "anthropic",
    modelID: "claude-sonnet",
    name: "Claude Sonnet",
    type: "chat",
    variants: [{ id: "low" }, { id: "medium" }, { id: "high" }],
  },
];

const DEFAULT_MODEL_INFO = {
  "openai::gpt-5": { providerName: "OpenAI", modelName: "GPT-5 Host" },
  "anthropic::claude-sonnet": { providerName: "Anthropic", modelName: "Claude Sonnet Host" },
};

const DEFAULT_DEFAULT_MODEL = { providerID: "openai", modelID: "gpt-5" };

const DEFAULT_SERVERS = [{ key: "local", name: "Local", label: "", state: "ready", isLocal: true, current: true }];

const DEFAULT_HEALTH = { local: { healthy: true, incompatible: false, checking: false } };

const BASE_TIME = 1700000000000;

function makeTask(overrides = {}) {
  return {
    id: "task-1",
    title: "Task",
    prompt: "Do the thing",
    projectID: "proj-1",
    server: "local",
    projectName: "Alpha",
    directory: "C:/work/alpha",
    model: {
      key: "openai::gpt-5",
      providerID: "openai",
      modelID: "gpt-5",
      name: "GPT-5",
      providerName: "OpenAI",
      variant: "",
      variantName: undefined,
    },
    status: "todo",
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    ...overrides,
  };
}

// Harness

function createHarness(setupFn, options = {}) {
  const errors = [];
  const requests = [];
  const toasts = [];
  const notifications = [];
  const announcements = [];
  const badgeCalls = [];
  const dialogEvents = [];
  const tabEvents = [];
  const openProjectCalls = [];
  const pickDirectoryCalls = [];
  const sessionOwners = [];
  const createdSessions = [];
  const commands = new Map();
  const dialogs = new Map();
  const slots = new Map();
  const titlebarItems = new Map();
  const editors = [];
  const stores = {};
  const timers = new Map();
  const pending = new Set();
  const sessionsById = new Map();

  let timerCounter = 0;
  let clock = BASE_TIME;
  let idCounter = 0;
  let sessionCounter = 0;
  let tabCounter = 0;
  let locale = "en";
  let disposed = false;
  let badge = 0;
  let openDialogs = new Set();
  let tabs = [];
  let routedSession = null;
  let refreshCount = 0;

  const projects = options.projects ?? DEFAULT_PROJECTS;
  const models = options.models ?? DEFAULT_MODELS;
  const modelInfo = options.modelInfo ?? DEFAULT_MODEL_INFO;
  const defaultModel = options.defaultModel ?? DEFAULT_DEFAULT_MODEL;
  const servers = options.servers ?? DEFAULT_SERVERS;
  const healthByKey = options.healthByKey ?? DEFAULT_HEALTH;
  const currentServer = options.currentServer ?? "local";
  let canWrite = options.canWrite ?? true;

  // --- cooperative scheduler (`globalThis.task`) ---------------------------
  const task = {
    signal: new AbortController().signal,
    spawn(fn, ...args) {
      const record = { cancelled: false };
      const handle = {
        cancel() {
          record.cancelled = true;
        },
      };
      let result;
      try {
        result = fn(...args);
      } catch (err) {
        errors.push(err);
        return handle;
      }
      if (result && typeof result.then === "function") {
        const promise = Promise.resolve(result);
        pending.add(promise);
        promise.then(
          () => {
            pending.delete(promise);
          },
          (err) => {
            pending.delete(promise);
            if (!record.cancelled) errors.push(err);
          },
        );
      }
      return handle;
    },
    defer(fn, ...args) {
      return task.spawn(fn, ...args);
    },
    delay(seconds, fn, ...args) {
      const id = ++timerCounter;
      const ms = Math.max(0, Math.round(Number(seconds) * 1000));
      const record = { id, ms, fn, args, cancelled: false, fired: false, timer: null, handle: null };
      record.timer = setTimeout(() => {
        timers.delete(id);
        if (record.cancelled || record.fired) return;
        record.fired = true;
        task.spawn(fn, ...args);
      }, ms);
      record.handle = {
        cancel() {
          record.cancelled = true;
          clearTimeout(record.timer);
          timers.delete(id);
        },
      };
      timers.set(id, record);
      return record.handle;
    },
    wait(seconds = 0) {
      return new Promise((resolve) => setTimeout(() => resolve(seconds), Math.max(0, Number(seconds) * 1000)));
    },
    cancel(handle) {
      if (handle && typeof handle.cancel === "function") handle.cancel();
    },
  };

  // --- stores ---------------------------------------------------------------
  function storeValue(name, initial) {
    if (stores[name]) return stores[name].store;
    let value = initial;
    let version = 0;
    const sig = createSignal(errors);
    const store = {
      Get() {
        return value;
      },
      Set(next) {
        if (Object.is(next, value)) return;
        value = next;
        version++;
        sig.fire(next);
      },
      Version() {
        return version;
      },
      Changed: publicSignal(sig),
    };
    stores[name] = { store, fire: sig.fire, signal: sig.signal };
    return store;
  }

  // --- editors --------------------------------------------------------------
  function createEditor(initial = "") {
    let text = String(initial ?? "");
    let version = 0;
    const changedSig = createSignal(errors);
    const submittedSig = createSignal(errors);
    const focusSig = createSignal(errors);
    const keySig = createSignal(errors);
    const editor = {
      Text() {
        return text;
      },
      SetText(next) {
        text = String(next ?? "");
        version++;
      },
      Version() {
        return version;
      },
      Focus() {},
      Blur() {},
      SelectAll() {},
      Focused() {
        return false;
      },
      Selection() {
        return { start: 0, stop: 0 };
      },
      SetSelection() {},
      SelectionUtf16() {
        return { anchor: 0, focus: 0 };
      },
      SetSelectionUtf16() {
        return false;
      },
      Insert(value) {
        text += String(value ?? "");
        version++;
        changedSig.fire(text);
      },
      Undo() {},
      Redo() {},
      Changed: publicSignal(changedSig),
      Submitted: publicSignal(submittedSig),
      FocusChanged: publicSignal(focusSig),
      KeyPressed: publicSignal(keySig),
    };
    const record = {
      editor,
      setUserText(next) {
        text = String(next ?? "");
        version++;
        changedSig.fire(text);
      },
      userSubmit() {
        submittedSig.fire(text);
      },
    };
    editors.push(record);
    return editor;
  }

  // --- i18n -----------------------------------------------------------------
  const i18nChanged = createSignal(errors);
  const catalogs = { en: EN, vi: VI };
  function translate(key, args) {
    const catalog = catalogs[locale] ?? EN;
    let resolved = key;
    if (args && typeof args.count === "number") {
      const category = args.count === 1 ? "one" : "other";
      if (Object.prototype.hasOwnProperty.call(catalog, `${key}.${category}`)) resolved = `${key}.${category}`;
      else if (Object.prototype.hasOwnProperty.call(catalog, `${key}.other`)) resolved = `${key}.other`;
    }
    const template = Object.prototype.hasOwnProperty.call(catalog, resolved) ? catalog[resolved] : key;
    return template.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (_match, name) =>
      args && name in args && args[name] !== undefined && args[name] !== null ? String(args[name]) : "",
    );
  }

  // --- mock server ----------------------------------------------------------
  function defaultRequest(method, url, body) {
    if (method === "GET" && url === "/api/project") {
      return {
        ok: true,
        status: 200,
        json: projects.map((p) => ({
          id: p.id,
          name: p.name,
          canonical: p.canonical,
          time: { active: p.updatedAt ?? 0, updated: p.updatedAt ?? 0 },
        })),
      };
    }
    if (method === "GET" && url.startsWith("/api/model/default")) {
      return { ok: true, status: 200, json: { data: defaultModel } };
    }
    if (method === "GET" && (url.startsWith("/api/model?") || url === "/api/model")) {
      return { ok: true, status: 200, json: { data: models } };
    }
    if (method === "GET" && url.startsWith("/api/location?")) {
      const query = url.slice(url.indexOf("?") + 1);
      const match = query.match(/location%5Bdirectory%5D=([^&]*)/);
      const dir = core.canonicalPath(decodeURIComponent(match ? match[1] : ""));
      const project = projects.find((p) => core.samePath(p.canonical, dir));
      if (!project) return { ok: false, status: 404, text: `no project for ${dir}` };
      return {
        ok: true,
        status: 200,
        json: {
          directory: project.canonical,
          project: {
            id: project.id,
            name: project.name,
            directory: project.canonical,
            canonical: project.canonical,
            time: { active: project.updatedAt ?? 0, updated: project.updatedAt ?? 0 },
          },
        },
      };
    }
    if (method === "POST" && url === "/api/session") {
      const id = `sess-${++sessionCounter}`;
      createdSessions.push({ id, body });
      return { ok: true, status: 200, json: { data: { id } } };
    }
    if (method === "POST" && /^\/api\/session\/[^/]+\/prompt$/.test(url)) {
      return { ok: true, status: 200, json: { data: {} } };
    }
    if (method === "POST" && /^\/api\/session\/[^/]+\/interrupt$/.test(url)) {
      return { ok: true, status: 200, json: { data: {} } };
    }
    if (method === "GET" && /^\/api\/session\/[^/]+$/.test(url)) {
      const id = decodeURIComponent(url.split("/").pop() ?? "");
      const outcome = (options.sessionOutcomes && options.sessionOutcomes[id]) ?? "succeeded";
      return { ok: true, status: 200, json: { data: { id, outcome } } };
    }
    return { ok: false, status: 404, text: `unmocked request: ${method} ${url}` };
  }

  // --- signals --------------------------------------------------------------
  const signals = {
    i18nChanged,
    serverConnected: createSignal(errors),
    serversChanged: createSignal(errors),
    sessionsChanged: createSignal(errors),
    sessionsRoutedChanged: createSignal(errors),
    modelsChanged: createSignal(errors),
    tabsChanged: createSignal(errors),
    routeChanged: createSignal(errors),
    localeChanged: createSignal(errors),
    reducedMotionChanged: createSignal(errors),
    visibilityChanged: createSignal(errors),
    beforeQuit: createSignal(errors),
    hostWindowClosed: createSignal(errors),
    disposing: createSignal(errors),
    focusChanged: createSignal(errors),
  };

  // --- services -------------------------------------------------------------
  const services = {
    Server: {
      RequestAsync: async (method, url, body, opts) => {
        requests.push({ method, url, body, opts });
        if (typeof options.request === "function") {
          const custom = await options.request(method, url, body, opts, h);
          if (custom !== undefined) return custom;
        }
        return defaultRequest(method, url, body);
      },
      EncodeUri: (text) => encodeURIComponent(String(text)),
      CanWrite: () => canWrite,
      Connected: publicSignal(signals.serverConnected),
      Version: () => "test",
      IsLocal: () => true,
      IsLive: () => true,
      Invalidate() {},
    },
    Servers: {
      List: () => servers.map((s) => ({ ...s })),
      Health: (key) => healthByKey[key] ?? null,
      Current: () => currentServer,
      Changed: publicSignal(signals.serversChanged),
    },
    Sessions: {
      Get: (id) => sessionsById.get(id) ?? null,
      List: () => [...sessionsById.values()],
      Open: () => [...sessionsById.values()],
      Routed: () => routedSession,
      SetOwner: (sessionId, spec) => {
        sessionOwners.push({ sessionId, spec });
      },
      Changed: publicSignal(signals.sessionsChanged),
      RoutedChanged: publicSignal(signals.sessionsRoutedChanged),
    },
    Models: {
      Get: (providerID, modelID) => modelInfo[`${providerID}::${modelID}`],
      List: () => [],
      SetBadges() {},
      Changed: publicSignal(signals.modelsChanged),
    },
    Store: {
      Value: storeValue,
      Memory: storeValue,
    },
    Tabs: {
      List: () => tabs.map((tab) => ({ ...tab })),
      Open: (spec) => {
        const id = `tab-${++tabCounter}`;
        tabs.push({ id, kind: "session", server: (spec && spec.server) || "local", directory: (spec && spec.directory) || "", active: true });
        tabEvents.push({ type: "open", id, spec });
        return id;
      },
      Focus: (tabId) => {
        tabEvents.push({ type: "focus", id: tabId });
      },
      Close: (tabId) => {
        tabs = tabs.filter((tab) => tab.id !== tabId);
        tabEvents.push({ type: "close", id: tabId });
      },
      Move() {},
      Changed: publicSignal(signals.tabsChanged),
    },
    Notifications: {
      Notify: (spec) => {
        notifications.push(spec);
      },
    },
    Dialog: {
      Open: (id) => {
        openDialogs = new Set([id]);
        dialogEvents.push({ type: "open", id });
      },
      Close: () => {
        openDialogs = new Set();
        dialogEvents.push({ type: "close" });
      },
      IsOpen: (id) => openDialogs.has(id),
      AnyOpen: () => openDialogs.size > 0,
      ConfirmAsync: async () => false,
      AlertAsync: async () => {},
      PromptAsync: async () => null,
      SelectAsync: async () => null,
    },
    Layout: {
      OpenProject: (serverKey, title) => {
        openProjectCalls.push({ serverKey, title });
      },
      OpenPanel() {},
      TogglePanel() {},
      ClosePanel() {},
      HidePanel() {},
      OpenSettings() {},
      NewDraft() {},
      OpenDraft() {},
      Focus() {},
      Narrow: () => false,
    },
    Workspace: {
      PickDirectoryAsync: async (opts) => {
        pickDirectoryCalls.push(opts);
        return options.pickDirectory ?? null;
      },
      Relative: (p) => p,
    },
    System: {
      Now: () => clock++,
      RandomId: () => `id-${++idCounter}`,
      UtcOffset: () => 0,
      CopyText() {},
      OpenExternal() {},
      Reveal() {},
      OpenPath: () => false,
    },
    Toast: {
      Show: (spec) => {
        toasts.push(spec);
        return { Dismiss() {}, Update() {} };
      },
      Info: (title, description) => services.Toast.Show({ title, description, variant: "default" }),
      Success: (title, description) => services.Toast.Show({ title, description, variant: "success" }),
      Error: (title, description) => services.Toast.Show({ title, description, variant: "error" }),
    },
    I18n: {
      T: translate,
      Has: (key) => Object.prototype.hasOwnProperty.call(catalogs[locale] ?? EN, key),
      Locale: () => ({ id: locale, name: locale === "vi" ? "Tiếng Việt" : "English", direction: "ltr" }),
      Direction: () => "ltr",
      Plural: (count) => (count === 1 ? "one" : "other"),
      Number: (value) => String(value),
      Date: (ms, style) => {
        const iso = new Date(ms).toISOString();
        return style === "time" ? iso.slice(11, 19) : iso.slice(0, 10);
      },
      RelativeTime: (value, unit) => `${value} ${unit}`,
      RelativeDay: () => null,
      List: (items) => items.join(", "),
      Changed: publicSignal(i18nChanged),
    },
    App: {
      Version: "0.0.0-test",
      Channel: "test",
      Platform: "win32",
      Locale: () => locale,
      Announce: (message, politeness) => {
        announcements.push({ message, politeness });
      },
      SetBadge: (count) => {
        const next = typeof count === "number" && count > 0 ? count : 0;
        badge = next;
        badgeCalls.push(next);
      },
      Route: () => ({ name: "home" }),
      RouteChanged: publicSignal(signals.routeChanged),
      LocaleChanged: publicSignal(signals.localeChanged),
      ReducedMotionChanged: publicSignal(signals.reducedMotionChanged),
      VisibilityChanged: publicSignal(signals.visibilityChanged),
      BeforeQuit: publicSignal(signals.beforeQuit),
      HostWindowClosed: publicSignal(signals.hostWindowClosed),
    },
  };

  function contribution() {
    return {
      Refresh() {
        refreshCount++;
      },
      Withdraw() {},
    };
  }

  const ctx = {
    half: "window",
    contract: "1.22",
    options: {},
    services,
    CreateSignal() {
      const sig = createSignal(errors);
      return {
        Connect: sig.signal.Connect,
        Once: sig.signal.Once,
        Wait: sig.signal.Wait,
        Fire: sig.fire,
        Version: sig.version,
      };
    },
    CreateEditor: (initial) => createEditor(initial),
    BindHotState() {},
    Disposing: publicSignal(signals.disposing),
    FocusChanged: publicSignal(signals.focusChanged),
    AddDialog: (spec) => {
      dialogs.set(spec.id, spec);
      return contribution();
    },
    AddSlot: (spec) => {
      slots.set(spec.id, spec);
      return contribution();
    },
    AddTitlebarItem: (spec) => {
      titlebarItems.set(spec.id, spec);
      return contribution();
    },
    AddCommand: (spec) => {
      commands.set(spec.id, spec);
      return contribution();
    },
    GetService: (name) => services[name],
  };

  const view = {
    dark: false,
    reducedMotion: false,
    Handler: (callback) => callback,
    Memo: (_key, _version, build) => build(),
  };

  // `h` is referenced by options.request; define it before invoking setup.
  const h = {
    errors,
    requests,
    toasts,
    notifications,
    announcements,
    badgeCalls,
    dialogEvents,
    tabEvents,
    openProjectCalls,
    pickDirectoryCalls,
    sessionOwners,
    createdSessions,
    sessionsById,
    commands,
    dialogs,
    slots,
    titlebarItems,
    editors,
    stores,
    signals,
    timers,
    pending,
    view,
    services,
    task,
    ctx,
    get badge() {
      return badge;
    },
    get disposed() {
      return disposed;
    },
    get refreshCount() {
      return refreshCount;
    },
    get locale() {
      return locale;
    },
    advanceClock(ms) {
      clock += ms;
    },
    setLocale(next) {
      locale = next;
      signals.localeChanged.fire({ id: next });
      i18nChanged.fire({ id: next });
    },
    setCanWrite(value) {
      canWrite = !!value;
    },
    setRoutedSession(session) {
      routedSession = session;
    },
    getTabs() {
      return tabs;
    },
    getOpenDialogs() {
      return [...openDialogs];
    },
    getTasks() {
      return stores.tasks ? stores.tasks.store.Get() : [];
    },
    setTasks(next) {
      stores.tasks.store.Set(next);
    },
    renderDialog() {
      const spec = dialogs.get("board");
      if (!spec) throw new Error("board dialog was not registered");
      return spec.render(view);
    },
    renderHome(props = {}) {
      const spec = slots.get("home-kanban");
      if (!spec) throw new Error("home-kanban slot was not registered");
      return spec.render(view, { directory: "", server: "", ...props });
    },
    runDelays() {
      const due = [...timers.values()];
      timers.clear();
      let fired = 0;
      for (const record of due) {
        if (record.cancelled || record.fired) continue;
        record.fired = true;
        clearTimeout(record.timer);
        fired++;
        task.spawn(record.fn, ...record.args);
      }
      return fired;
    },
    pendingDelayCount() {
      return timers.size;
    },
    async flush() {
      for (let round = 0; round < 200; round++) {
        await new Promise((resolve) => setImmediate(resolve));
        if (pending.size > 0) {
          await Promise.allSettled([...pending]);
          continue;
        }
        await Promise.resolve();
        await new Promise((resolve) => setImmediate(resolve));
        if (pending.size === 0) return;
      }
      throw new Error("harness flush did not settle");
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      signals.disposing.fire("quit");
    },
    clearTimers() {
      for (const record of timers.values()) {
        record.cancelled = true;
        clearTimeout(record.timer);
      }
      timers.clear();
    },
    async teardown() {
      if (!disposed) {
        disposed = true;
        signals.disposing.fire("quit");
      }
      this.clearTimers();
      for (let round = 0; round < 50 && pending.size > 0; round++) {
        await Promise.allSettled([...pending]);
        await new Promise((resolve) => setImmediate(resolve));
      }
      this.clearTimers();
      for (const record of Object.values(signals)) record.clear();
    },
  };

  globalThis.task = task;
  setupFn(ctx);
  return h;
}

// Plugin loading (once per test file)

let setupPromise = null;

function loadPluginSetup() {
  if (!setupPromise) {
    setupPromise = (async () => {
      const hooks = registerHooks({
        resolve(specifier, context, nextResolve) {
          if (specifier === "@opencode/plugin") return { url: "kanban-stub:plugin", shortCircuit: true };
          if (specifier === "@opencode/ui") return { url: "kanban-stub:ui", shortCircuit: true };
          return nextResolve(specifier, context);
        },
        load(url, context, nextLoad) {
          if (url === "kanban-stub:plugin") return { format: "commonjs", source: PLUGIN_STUB_SOURCE, shortCircuit: true };
          if (url === "kanban-stub:ui") return { format: "commonjs", source: UI_STUB_SOURCE, shortCircuit: true };
          return nextLoad(url, context);
        },
      });
      // Node warns MODULE_TYPELESS_PACKAGE_JSON because plugin/package.json has no "type" field;
      // the plugin entry is CommonJS (like the host's built-in plugins), so the warning is expected noise here.
      const originalEmitWarning = process.emitWarning;
      const isTypelessWarning = (value) => {
        if (typeof value === "string") return value.includes("MODULE_TYPELESS_PACKAGE_JSON");
        if (value && typeof value === "object") {
          return (
            value.code === "MODULE_TYPELESS_PACKAGE_JSON" ||
            (typeof value.message === "string" && value.message.includes("MODULE_TYPELESS_PACKAGE_JSON"))
          );
        }
        return false;
      };
      process.emitWarning = function filteredEmitWarning(warning, ...rest) {
        if (isTypelessWarning(warning) || rest.some(isTypelessWarning)) return;
        return originalEmitWarning.call(this, warning, ...rest);
      };
      try {
        await import(pathToFileURL(INIT_PATH).href);
      } finally {
        // let the warning scheduled by emitWarning's nextTick pass through the filter
        await new Promise((resolve) => setImmediate(resolve));
        process.emitWarning = originalEmitWarning;
        hooks.deregister();
      }
      const setup = globalThis.__kanbanSetup;
      if (typeof setup !== "function") throw new Error("plugin.defineWindow did not capture a setup function");
      return setup;
    })();
  }
  return setupPromise;
}

async function withHarness(options, fn) {
  const setup = await loadPluginSetup();
  const h = createHarness(setup, options);
  let failure = null;
  try {
    await fn(h);
  } catch (err) {
    failure = err;
  }
  try {
    await h.teardown();
  } catch (err) {
    if (!failure) failure = err;
  }
  if (failure) throw failure;
  assert.deepEqual(h.errors, [], "plugin tasks or signal callbacks threw an unexpected error");
}

function selectSegment(node, value) {
  assert.ok(node, "selectSegment(): expected a segmented control");
  const handler = node.props && node.props.onChange;
  assert.equal(
    typeof handler,
    "function",
    `selectSegment(): node key=${node.props && node.props.key} has no onChange handler`,
  );
  handler({ kind: "change", value });
}

function pressRunButtonFor(tree, taskId) {
  const card = nodeByKey(tree, taskId);
  assert.ok(card, `card for ${taskId} should be rendered`);
  const run = findNode(card, (node) => node.props.key === "run" && typeof node.props.onPress === "function");
  assert.ok(run, `run button for ${taskId} should exist`);
  assert.equal(run.props.text, EN["action.run"]);
  press(run);
}

// Tests

test("registers the board dialog, home slot, titlebar item and commands", async () => {
  await withHarness({}, async (h) => {
    assert.equal(h.dialogs.has("board"), true);
    const dialog = h.dialogs.get("board");
    assert.equal(dialog.id, "board");
    assert.equal(dialog.size, "fullscreen");
    assert.equal(typeof dialog.render, "function");
    assert.equal(typeof dialog.onDismiss, "function");

    const slot = h.slots.get("home-kanban");
    assert.ok(slot);
    assert.equal(slot.at, "home.main");
    assert.equal(slot.order, 30);

    const titlebar = h.titlebarItems.get("toggle");
    assert.ok(titlebar);
    assert.equal(titlebar.show().pressed, false);

    const ids = [...h.commands.keys()].sort();
    assert.deepEqual(ids, ["new-task", "open"]);
    assert.equal(h.commands.get("open").slash.name, "kanban");

    assert.equal(h.renderDialog(), null);

    await h.flush();
    assert.deepEqual(h.errors, []);
  });
});

test("(a) choosing a project from the filter picker closes the modal and returns to the filtered board", async () => {
  await withHarness({}, async (h) => {
    h.setTasks([
      makeTask({ id: "task-alpha", title: "Alpha task", projectID: "proj-1", directory: "C:/work/alpha", updatedAt: BASE_TIME + 20 }),
      makeTask({
        id: "task-beta",
        title: "Beta task",
        projectID: "proj-2",
        projectName: "Beta",
        directory: "C:/work/beta",
        updatedAt: BASE_TIME + 10,
      }),
    ]);

    h.commands.get("open").run();
    assert.deepEqual(h.getOpenDialogs(), ["board"]);
    let tree = h.renderDialog();
    assert.ok(tree, "board dialog should render after open command");
    assert.ok(nodeByKey(tree, "board-screen"));
    assert.equal(findNode(tree, (n) => n.props.key === "modal-layer"), null);
    assert.ok(nodeByKey(tree, "task-alpha"));
    assert.ok(nodeByKey(tree, "task-beta"));

    press(nodeByKey(tree, "filter"));
    await h.flush();
    tree = h.renderDialog();
    const modal = nodeByKey(tree, "modal-layer");
    assert.ok(modal, "project picker modal should be shown");
    assert.ok(nodeByKey(modal, "project-modal"));
    assert.equal(findNode(tree, (n) => n.props.key === "compose-screen"), null);

    const projectRows = allNodes(
      modal,
      (n) =>
        n.props &&
        typeof n.props.key === "string" &&
        n.props.key.startsWith("project-local-") &&
        typeof n.props.onPress === "function",
    );
    assert.equal(projectRows.length, 2, "both projects should be offered");
    const alphaRow = projectRows.find((n) => n.props.key === "project-local-proj-1");
    assert.ok(alphaRow, "Alpha project option should exist");

    press(alphaRow);
    await h.flush();
    tree = h.renderDialog();

    assert.equal(
      findNode(tree, (n) => n.props.key === "modal-layer"),
      null,
      "modal layer must close after choosing a project",
    );
    assert.ok(nodeByKey(tree, "board-screen"), "filter picker returns to the (filtered) board");
    assert.equal(nodeByKey(tree, "filter").props.text, "Alpha", "filter button should show the selected project");
    assert.ok(nodeByKey(tree, "task-alpha"), "task of the selected project stays visible");
    assert.equal(findNode(tree, (n) => n.props.key === "task-beta"), null, "other project's task is filtered out");
  });
});

test("(a2) choosing a project in the compose project picker closes the modal and keeps the compose screen", async () => {
  await withHarness({}, async (h) => {
    h.commands.get("open").run();
    let tree = h.renderDialog();

    press(nodeByKey(tree, "new"));
    await h.flush();
    tree = h.renderDialog();
    assert.ok(nodeByKey(tree, "compose-screen"), "compose screen should be shown");
    assert.equal(findNode(tree, (n) => n.props.key === "modal-layer"), null);
    const initialTrigger = nodeByKey(tree, "project-trigger");
    assert.ok(collectTexts(initialTrigger).includes("Alpha"));

    press(initialTrigger);
    await h.flush();
    tree = h.renderDialog();
    const modal = nodeByKey(tree, "modal-layer");
    assert.ok(modal, "project picker modal should be shown");
    const betaRow = allNodes(
      modal,
      (n) => n.props && n.props.key === "project-local-proj-2" && typeof n.props.onPress === "function",
    )[0];
    assert.ok(betaRow, "Beta project option should exist");

    press(betaRow);
    await h.flush();
    tree = h.renderDialog();

    assert.equal(
      findNode(tree, (n) => n.props.key === "modal-layer"),
      null,
      "modal layer must close after choosing a project",
    );
    assert.ok(nodeByKey(tree, "compose-screen"), "compose screen must be shown after choosing a project");
    const updatedTexts = collectTexts(nodeByKey(tree, "project-trigger"));
    assert.ok(updatedTexts.includes("Beta"), `project value should update to Beta, got ${JSON.stringify(updatedTexts)}`);
    assert.ok(updatedTexts.includes("C:/work/beta"));
  });
});

test("(b) new-task command clears an open modal and opens the compose screen", async () => {
  await withHarness({}, async (h) => {
    h.commands.get("open").run();
    let tree = h.renderDialog();
    press(nodeByKey(tree, "filter"));
    await h.flush();
    tree = h.renderDialog();
    assert.ok(nodeByKey(tree, "modal-layer"), "project modal should be open");
    assert.ok(nodeByKey(tree, "project-modal"));
    assert.equal(findNode(tree, (n) => n.props.key === "compose-screen"), null);

    h.commands.get("new-task").run();
    await h.flush();
    tree = h.renderDialog();

    assert.equal(
      findNode(tree, (n) => n.props.key === "modal-layer"),
      null,
      "modal layer must close when new-task is invoked",
    );
    assert.ok(nodeByKey(tree, "compose-screen"), "compose screen should be shown");
    assert.ok(collectTexts(nodeByKey(tree, "project-trigger")).includes("Alpha"));
    assert.ok(collectTexts(nodeByKey(tree, "model-trigger")).includes("GPT-5"));
  });
});

test("(c) compose screen renders the localized field labels", async () => {
  await withHarness({}, async (h) => {
    h.commands.get("new-task").run();
    await h.flush();
    const tree = h.renderDialog();
    assert.ok(nodeByKey(tree, "compose-screen"));
    const texts = collectTexts(tree);
    for (const label of ["Prompt", "Project", "Model", "Effort"]) {
      assert.ok(
        texts.includes(label),
        `compose screen should render label "${label}"; rendered texts: ${JSON.stringify(texts)}`,
      );
    }
    assert.ok(texts.includes("Execution"));
    assert.ok(texts.includes("Default") || texts.includes("High"), "effort segmented control should be rendered");

    assert.ok(collectTexts(nodeByKey(tree, "prompt-wrap")).includes("Prompt"));
    assert.ok(collectTexts(nodeByKey(tree, "project-trigger")).includes("Project"));
    assert.ok(collectTexts(nodeByKey(tree, "model-trigger")).includes("Model"));
    assert.ok(collectTexts(nodeByKey(tree, "effort-block")).includes("Effort"));
  });
});

test("(d) a second task in the same project is queued while the first one is doing", async () => {
  await withHarness({}, async (h) => {
    h.setTasks([
      makeTask({
        id: "task-1",
        title: "First task",
        prompt: "First prompt",
        status: "todo",
        updatedAt: BASE_TIME + 200,
        createdAt: BASE_TIME + 100,
        model: {
          key: "openai::gpt-5",
          providerID: "openai",
          modelID: "gpt-5",
          name: "GPT-5",
          providerName: "OpenAI",
          variant: "high",
          variantName: "High",
        },
      }),
      makeTask({
        id: "task-2",
        title: "Second task",
        prompt: "Second prompt",
        status: "todo",
        updatedAt: BASE_TIME + 100,
        createdAt: BASE_TIME + 50,
      }),
    ]);

    h.commands.get("open").run();
    let tree = h.renderDialog();
    assert.ok(nodeByKey(tree, "task-1"));
    assert.ok(nodeByKey(tree, "task-2"));

    pressRunButtonFor(tree, "task-1");
    await h.flush();

    let tasks = h.getTasks();
    let first = tasks.find((t) => t.id === "task-1");
    let second = tasks.find((t) => t.id === "task-2");
    assert.equal(first.status, "doing");
    assert.equal(typeof first.sessionID, "string");
    assert.ok(first.sessionID.length > 0);
    assert.equal(typeof first.startedAt, "number");
    assert.equal(second.status, "todo");
    assert.equal(second.sessionID, undefined);
    assert.equal(h.createdSessions.length, 1, "only the first task creates a session");
    assert.equal(h.createdSessions[0].id, first.sessionID);

    const createBody = h.createdSessions[0].body;
    assert.equal(createBody.title, "First task");
    assert.deepEqual(createBody.model, { id: "gpt-5", providerID: "openai", variant: "high" });
    assert.deepEqual(createBody.location, { directory: "C:/work/alpha" });
    assert.ok(
      h.requests.some(
        (r) => r.method === "POST" && r.url === `/api/session/${first.sessionID}/prompt` && r.body && r.body.text === "First prompt",
      ),
      "prompt should be sent to the created session",
    );
    assert.deepEqual(h.sessionOwners.map((o) => o.sessionId), [first.sessionID]);
    assert.equal(h.badge, 1, "badge counts the running task");

    tree = h.renderDialog();
    pressRunButtonFor(tree, "task-2");
    await h.flush();

    tasks = h.getTasks();
    first = tasks.find((t) => t.id === "task-1");
    second = tasks.find((t) => t.id === "task-2");
    assert.equal(first.status, "doing", "first task keeps running");
    assert.equal(second.status, "queued", "second task in the same project must be queued");
    assert.equal(second.sessionID, undefined, "queued task must not have a session yet");
    assert.equal(typeof second.queuedAt, "number");
    assert.equal(h.createdSessions.length, 1, "queued task must not create a session");
    assert.ok(
      h.toasts.some((toast) => toast.title === EN["toast.task.queued"] && toast.description === "Second task"),
      "queued toast should be shown",
    );
    assert.equal(h.badge, 2, "badge counts doing + queued tasks");
    tree = h.renderDialog();
    const queuedCard = nodeByKey(tree, "task-2");
    assert.ok(queuedCard);
    assert.equal(findNode(queuedCard, (n) => n.props.key === "run"), null);
  });
});

test("(d2) a queued task starts automatically once the running task finishes", async () => {
  await withHarness({}, async (h) => {
    h.setTasks([
      makeTask({ id: "task-1", title: "First task", status: "todo", updatedAt: BASE_TIME + 200 }),
      makeTask({ id: "task-2", title: "Second task", status: "todo", updatedAt: BASE_TIME + 100 }),
    ]);

    h.commands.get("open").run();
    let tree = h.renderDialog();
    pressRunButtonFor(tree, "task-1");
    await h.flush();
    tree = h.renderDialog();
    pressRunButtonFor(tree, "task-2");
    await h.flush();

    let tasks = h.getTasks();
    assert.equal(tasks.find((t) => t.id === "task-1").status, "doing");
    assert.equal(tasks.find((t) => t.id === "task-2").status, "queued");
    assert.equal(h.createdSessions.length, 1);
    assert.ok(h.pendingDelayCount() >= 1, "reconcile timer should be scheduled");

    const fired = h.runDelays();
    assert.ok(fired >= 1, "expected at least one delayed callback");
    await h.flush();

    tasks = h.getTasks();
    const first = tasks.find((t) => t.id === "task-1");
    const second = tasks.find((t) => t.id === "task-2");
    assert.equal(first.status, "done");
    assert.equal(typeof first.finishedAt, "number");
    assert.equal(second.status, "doing", "queued task should start after the first one finishes");
    assert.equal(typeof second.sessionID, "string");
    assert.notEqual(second.sessionID, first.sessionID);
    assert.equal(second.queuedAt, undefined);
    assert.equal(h.createdSessions.length, 2);
    assert.ok(h.toasts.some((toast) => toast.title === EN["toast.task.done"] && toast.description === "First task"));
    assert.ok(h.notifications.some((n) => n.id === `opencode-kanban:done:${first.sessionID}`));
    assert.ok(h.announcements.some((a) => a.politeness === "polite"));
    assert.equal(h.badge, 1, "only the second task is active now");
  });
});

test("(e) after dispose, stale handlers do not start tasks, toast or update the badge", async () => {
  await withHarness({}, async (h) => {
    h.setTasks([makeTask({ id: "task-1", title: "Stale task", status: "todo" })]);
    h.commands.get("open").run();
    const tree = h.renderDialog();
    const card = nodeByKey(tree, "task-1");
    assert.ok(card);
    const runButton = findNode(card, (n) => n.props.key === "run" && typeof n.props.onPress === "function");
    assert.ok(runButton);
    await h.flush();

    const stalePress = runButton.props.onPress;

    h.dispose();
    assert.equal(h.badge, 0, "dispose clears the badge");
    const badgeCallsAfterDispose = h.badgeCalls.length;
    const toastsAfterDispose = h.toasts.length;
    const sessionsBefore = h.createdSessions.length;

    stalePress();
    await h.flush();
    assert.equal(h.createdSessions.length, sessionsBefore, "no session may be created after dispose");
    assert.equal(h.getTasks().find((t) => t.id === "task-1").status, "todo");
    assert.equal(h.toasts.length, toastsAfterDispose, "no toast after dispose");

    h.setTasks([makeTask({ id: "task-2", title: "New", status: "todo" })]);
    await h.flush();
    assert.equal(h.toasts.length, toastsAfterDispose);
    assert.equal(h.badgeCalls.length, badgeCallsAfterDispose);
    assert.equal(h.pendingDelayCount(), 0, "no reconcile timer scheduled after dispose");

    h.signals.i18nChanged.fire({ id: "vi" });
    await h.flush();
    assert.equal(h.toasts.length, toastsAfterDispose);
    assert.equal(h.badgeCalls.length, badgeCallsAfterDispose);
  });
});

test("compose form saves a new task and returns to the board", async () => {
  await withHarness({}, async (h) => {
    h.commands.get("new-task").run();
    await h.flush();
    let tree = h.renderDialog();
    assert.ok(nodeByKey(tree, "compose-screen"));

    // Editors are created in order: title, prompt, search, projectSearch, serverSearch, modelSearch.
    assert.equal(h.editors.length, 6);
    h.editors[1].setUserText("Fix the login bug\nmore details");
    h.editors[0].setUserText("Login fix");

    press(nodeByKey(tree, "save"));
    await h.flush();

    const tasks = h.getTasks();
    assert.equal(tasks.length, 1);
    const created = tasks[0];
    assert.equal(created.id, "id-1");
    assert.equal(created.title, "Login fix");
    assert.equal(created.prompt, "Fix the login bug\nmore details");
    assert.equal(created.status, "todo");
    assert.equal(created.projectID, "proj-1");
    assert.equal(created.server, "local");
    assert.equal(created.projectName, "Alpha");
    assert.equal(created.directory, "C:/work/alpha");
    assert.deepEqual(created.model, {
      key: "openai::gpt-5",
      providerID: "openai",
      modelID: "gpt-5",
      name: "GPT-5",
      providerName: "OpenAI",
      variant: "high",
      variantName: "High",
    });

    const prefs = h.stores.prefs.store.Get();
    assert.equal(prefs.lastProjectID, "proj-1");
    assert.equal(prefs.lastProjectServer, "local");
    assert.equal(prefs.lastModelByProject["local\nproj-1"], "openai::gpt-5");
    assert.equal(prefs.lastVariantByModel["openai::gpt-5"], "high");

    tree = h.renderDialog();
    assert.equal(findNode(tree, (n) => n.props.key === "compose-screen"), null);
    assert.ok(nodeByKey(tree, "board-screen"));
    const card = nodeByKey(tree, created.id);
    assert.ok(card, "new task card should be rendered");
    assert.ok(collectTexts(card).includes("Login fix"));
    assert.equal(h.createdSessions.length, 0, "Save must not start the task");
    assert.ok(h.toasts.some((toast) => toast.title === EN["toast.task.created"] && toast.description === "Login fix"));
    assert.equal(h.badge, 0);
  });
});

test("model picker lists virtualList rows, closes on selection and updates effort options", async () => {
  await withHarness({}, async (h) => {
    h.commands.get("new-task").run();
    await h.flush();
    let tree = h.renderDialog();
    const modelTrigger = nodeByKey(tree, "model-trigger");
    assert.ok(collectTexts(modelTrigger).includes("GPT-5"));

    press(modelTrigger);
    await h.flush();
    tree = h.renderDialog();
    const modal = nodeByKey(tree, "modal-layer");
    assert.ok(modal, "model picker modal should be shown");
    assert.ok(nodeByKey(modal, "model-modal"));
    const claudeRow = allNodes(
      modal,
      (n) => n.props && n.props.key === "model-anthropic::claude-sonnet" && typeof n.props.onPress === "function",
    )[0];
    assert.ok(claudeRow, "Claude model row should be rendered by virtualList");

    press(claudeRow);
    await h.flush();
    tree = h.renderDialog();
    assert.equal(findNode(tree, (n) => n.props.key === "modal-layer"), null, "model modal should close");
    assert.ok(nodeByKey(tree, "compose-screen"));
    const modelTexts = collectTexts(nodeByKey(tree, "model-trigger"));
    assert.ok(modelTexts.includes("Claude Sonnet"), `model value should be Claude Sonnet, got ${JSON.stringify(modelTexts)}`);
    assert.ok(modelTexts.includes("Anthropic · claude-sonnet"));

    const effort = nodeByKey(tree, "effort");
    assert.ok(effort, "effort segmented control should be rendered");
    assert.equal(effort.props.value, "__default__");
    assert.deepEqual(
      effort.props.items.map((item) => item.label),
      ["Default", "Low", "Medium", "High"],
    );
    assert.ok(collectTexts(nodeByKey(tree, "effort-block")).includes("Default"));
  });
});

test("home slot renders task rows in home order and its New task button opens compose for the home directory", async () => {
  await withHarness({}, async (h) => {
    h.setTasks([
      makeTask({ id: "todo-task", title: "Todo work", status: "todo", updatedAt: BASE_TIME + 300 }),
      makeTask({
        id: "doing-task",
        title: "Doing work",
        status: "doing",
        sessionID: "sess-running",
        startedAt: BASE_TIME + 100,
        updatedAt: BASE_TIME + 100,
      }),
    ]);

    let tree = h.renderHome({ directory: "C:/work/beta", server: "local" });
    assert.ok(nodeByKey(tree, "home-kanban"));
    const rows = allNodes(tree, (n) => n.props && typeof n.props.key === "string" && n.props.key.startsWith("home-task-"));
    assert.deepEqual(rows.map((r) => r.props.key), ["home-task-doing-task", "home-task-todo-task"]);

    const titlebar = h.titlebarItems.get("toggle");
    assert.equal(titlebar.show().pressed, false);

    press(nodeByKey(tree, "new"));
    await h.flush();
    assert.deepEqual(h.getOpenDialogs(), ["board"]);
    assert.equal(titlebar.show().pressed, true);
    tree = h.renderDialog();
    assert.ok(nodeByKey(tree, "compose-screen"));
    const projectTexts = collectTexts(nodeByKey(tree, "project-trigger"));
    assert.ok(projectTexts.includes("Beta"), `home directory should preselect Beta, got ${JSON.stringify(projectTexts)}`);
  });
});

test("clear done removes completed and failed tasks from the Done column and keeps other tasks", async () => {
  await withHarness({}, async (h) => {
    h.setTasks([
      makeTask({ id: "done-task", title: "Done work", status: "done", sessionID: "sess-done", finishedAt: BASE_TIME + 5 }),
      makeTask({ id: "failed-task", title: "Failed work", status: "failed", sessionID: "sess-failed", error: "boom" }),
      makeTask({ id: "todo-task", title: "Todo work", status: "todo" }),
    ]);

    h.commands.get("open").run();
    let tree = h.renderDialog();
    const clearButton = nodeByKey(tree, "clear-done");
    assert.ok(clearButton, "Done column should offer a Clear done button");

    press(clearButton);
    tree = h.renderDialog();
    assert.ok(nodeByKey(tree, "clear-done-confirm"), "clear done should ask for confirmation first");
    assert.equal(h.getTasks().length, 3, "opening the confirmation must not remove tasks");

    press(nodeByKey(tree, "cancel-clear-done"));
    tree = h.renderDialog();
    assert.equal(nodeByKey(tree, "clear-done-confirm"), null);
    assert.equal(h.getTasks().length, 3, "cancel keeps every task");

    press(nodeByKey(tree, "clear-done"));
    tree = h.renderDialog();
    press(nodeByKey(tree, "confirm-clear-done"));
    await h.flush();

    assert.deepEqual(
      h.getTasks().map((t) => t.id),
      ["todo-task"],
      "only done and failed tasks are removed",
    );
    assert.equal(h.requests.filter((r) => r.url.endsWith("/interrupt")).length, 0, "finished sessions are kept");
    assert.ok(
      h.toasts.some((toast) => toast.title === "Removed 2 tasks from the board"),
      "clear done toast shows the removed count",
    );
  });
});

test("queued cards can be reordered up and down", async () => {
  await withHarness({}, async (h) => {
    h.setTasks([
      makeTask({
        id: "task-running",
        title: "Running",
        status: "doing",
        sessionID: "sess-run",
        startedAt: BASE_TIME,
      }),
      makeTask({
        id: "task-a",
        title: "Queue A",
        status: "queued",
        queuedAt: BASE_TIME + 10,
        queueOrder: 1,
      }),
      makeTask({
        id: "task-b",
        title: "Queue B",
        status: "queued",
        queuedAt: BASE_TIME + 20,
        queueOrder: 2,
      }),
    ]);

    h.commands.get("open").run();
    let tree = h.renderDialog();
    const cardA = nodeByKey(tree, "task-a");
    const cardB = nodeByKey(tree, "task-b");
    assert.ok(cardA && cardB);
    assert.equal(findNode(cardA, (n) => n.props.key === "queue-up"), null, "first queued card cannot move up");
    assert.ok(findNode(cardA, (n) => n.props.key === "queue-down"));
    assert.ok(findNode(cardB, (n) => n.props.key === "queue-up"));
    assert.equal(findNode(cardB, (n) => n.props.key === "queue-down"), null, "last queued card cannot move down");

    press(findNode(cardB, (n) => n.props.key === "queue-up"));
    await h.flush();
    const order = () =>
      Object.fromEntries(
        h
          .getTasks()
          .filter((t) => t.status === "queued")
          .map((t) => [t.id, t.queueOrder]),
      );
    assert.deepEqual(order(), { "task-b": 1, "task-a": 2 }, "move up swaps the two queued tasks");

    tree = h.renderDialog();
    press(findNode(nodeByKey(tree, "task-b"), (n) => n.props.key === "queue-down"));
    await h.flush();
    assert.deepEqual(order(), { "task-a": 1, "task-b": 2 }, "move down restores the original order");
  });
});

test("settings enable auto-retry and the retry budget is enforced", async () => {
  await withHarness({ sessionOutcomes: { "sess-1": "failed", "sess-2": "failed" } }, async (h) => {
    h.setTasks([makeTask({ id: "task-1", title: "Flaky task", status: "todo" })]);
    h.commands.get("open").run();
    let tree = h.renderDialog();
    press(nodeByKey(tree, "settings"));
    tree = h.renderDialog();
    assert.ok(nodeByKey(tree, "settings-modal"), "settings modal should open");

    selectSegment(nodeByKey(tree, "settings-retry"), "1");
    assert.equal(h.stores.prefs.store.Get().autoRetryLimit, 1, "auto-retry setting is stored");
    press(nodeByKey(tree, "modal-close"));
    tree = h.renderDialog();
    assert.equal(nodeByKey(tree, "settings-modal"), null, "settings modal should close");

    pressRunButtonFor(tree, "task-1");
    await h.flush();
    h.runDelays();
    await h.flush();

    let task = h.getTasks().find((t) => t.id === "task-1");
    assert.equal(task.status, "doing", "auto-retried task starts again");
    assert.equal(task.retryCount, 1);
    assert.equal(h.createdSessions.length, 2, "the retry creates a new session");
    assert.notEqual(h.createdSessions[1].id, h.createdSessions[0].id);
    assert.ok(
      h.toasts.some((toast) => toast.title === "Retrying task (1/1)"),
      "retry toast should be shown",
    );

    h.runDelays();
    await h.flush();
    task = h.getTasks().find((t) => t.id === "task-1");
    assert.equal(task.status, "failed", "the task stays failed once the retry budget is exhausted");
    assert.equal(task.retryCount, 1);
    assert.equal(h.createdSessions.length, 2, "no further session is created after the budget is used");
  });
});

test("task timeout interrupts the session and marks the task failed", async () => {
  await withHarness({}, async (h) => {
    h.setTasks([makeTask({ id: "task-1", title: "Long task", status: "todo" })]);
    h.commands.get("open").run();
    let tree = h.renderDialog();
    press(nodeByKey(tree, "settings"));
    tree = h.renderDialog();
    selectSegment(nodeByKey(tree, "settings-timeout"), "5");
    assert.equal(h.stores.prefs.store.Get().timeoutMinutes, 5, "timeout setting is stored");
    press(nodeByKey(tree, "modal-close"));
    tree = h.renderDialog();

    pressRunButtonFor(tree, "task-1");
    await h.flush();
    let task = h.getTasks().find((t) => t.id === "task-1");
    assert.equal(task.status, "doing");
    assert.equal(task.timeoutMinutes, 5);

    h.advanceClock(6 * 60 * 1000);
    h.runDelays();
    await h.flush();

    task = h.getTasks().find((t) => t.id === "task-1");
    assert.equal(task.status, "failed");
    assert.match(task.error || "", /Timed out after 5 min/);
    assert.ok(
      h.requests.some((r) => r.method === "POST" && r.url === "/api/session/sess-1/interrupt"),
      "the timed out session should be interrupted",
    );
    assert.equal(h.createdSessions.length, 1, "timeout does not create another session");
  });
});
