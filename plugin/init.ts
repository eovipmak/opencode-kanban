// CommonJS entry like OpenCode's built-in GUI plugins: local `require("./...")` calls need the
// module-scope `require` that the host's plugin wrapper provides.
const plugin = require("@opencode/plugin") as typeof import("@opencode/plugin");
const ui = require("@opencode/ui") as typeof import("@opencode/ui");

type TaskStatus = "todo" | "queued" | "doing" | "done" | "failed";
type LaneId = "todo" | "queued" | "doing" | "done";
type FormMode = "new" | "edit";
type Surface = "dialog" | "home";
type Screen = "board" | "compose";
type PickerFor = "form" | "filter";
type ServerPickerMode = "add" | "browse";
type ModalId = "" | "project" | "server" | "model" | "settings";
type NoticeKind = "info" | "success" | "error";
type TranslateArgs = Record<string, string | number>;
type Translate = (key: string, args?: TranslateArgs) => string;

interface VariantOption {
  id: string;
  label: string;
}

interface TaskModel {
  key: string;
  providerID: string;
  modelID: string;
  name: string;
  providerName: string;
  /** Empty = model default. */
  variant?: string;
  variantName?: string;
}

interface ModelOption extends TaskModel {
  label: string;
  variants: VariantOption[];
  defaultVariant: string;
}

interface KanbanTask {
  id: string;
  title: string;
  prompt: string;
  projectID: string;
  /** Server key (ServerInfo.key). Legacy tasks without this field are treated as "local". */
  server?: string;
  projectName: string;
  directory: string;
  model: TaskModel;
  status: TaskStatus;
  sessionID?: string;
  error?: string;
  startedAt?: number;
  finishedAt?: number;
  queuedAt?: number;
  /** Position among queued tasks (1-based); legacy queued tasks without it order by queuedAt. */
  queueOrder?: number;
  /** Automatic retries already used in the current failure streak. */
  retryCount?: number;
  /** Timeout in minutes captured when this run started (0/undefined = no timeout). */
  timeoutMinutes?: number;
  createdAt: number;
  updatedAt: number;
  /** Whether the session has ever been seen running (prevents marking it "done" too early). */
  seenRunning?: boolean;
  lastActiveAt?: number;
}

interface Prefs {
  lastProjectID: string;
  lastProjectServer: string;
  lastModelByProject: Record<string, string>;
  lastVariantByModel: Record<string, string>;
  /** Automatic retries after a failed run (0 = off). */
  autoRetryLimit: number;
  /** Per-task timeout in minutes (0 = off). */
  timeoutMinutes: number;
}

interface ProjectItem {
  server: string;
  key: string;
  id: string;
  name: string;
  path: string;
  updatedAt: number;
}

interface ServerItem {
  key: string;
  name: string;
  label: string;
  state: ServerState;
  health?: ServerHealth;
  isLocal: boolean;
  current: boolean;
}

interface ProjectsState {
  loading: boolean;
  loaded: boolean;
  error: string;
  projects: ProjectItem[];
}

interface ModelsState {
  loading: boolean;
  loaded: boolean;
  error: string;
  models: ModelOption[];
  defaultKey: string;
}

interface ColumnDef {
  id: LaneId;
  title: string;
  dot: SemanticToken;
  emptyIcon: IconName;
  emptyText: string;
}

interface RenderOpts {
  surface: Surface;
  directory: string;
  server: string;
}

interface ApiLocationProject {
  id?: string;
  directory?: string;
  canonical?: string;
  name?: string;
  vcs?: string;
  time?: { created?: number; updated?: number; active?: number };
}

interface ApiLocation {
  directory?: string;
  project?: ApiLocationProject;
  data?: ApiLocation;
}

interface ApiSession {
  id?: string;
  outcome?: string;
  time?: { created?: number; updated?: number; busy?: number; idle?: number };
}

interface CoreLib {
  canonicalPath(input: string): string;
  samePath(a: string, b: string): boolean;
  leafName(path: string): string;
  parseApiLocation(raw: unknown): { location: string; projectDirectory: string; project?: ApiLocationProject };
  deriveTitle(prompt: string, fallback?: string): string;
  projectKeyOf(server: string, id: string): string;
  modelCacheKey(server: string, directory: string): string;
  snapshotModel(model: TaskModel, variant: string): TaskModel;
  hasBusyConflict(
    tasks: KanbanTask[],
    starting: { has(id: string): boolean },
    taskID: string,
    serverKey: string,
    directory: string,
    serverOf: (task: KanbanTask) => string,
  ): boolean;
  appendToQueue(tasks: KanbanTask[], id: string, now: number): KanbanTask[];
  moveQueuedTask(tasks: KanbanTask[], id: string, delta: number): KanbanTask[] | null;
  homeTaskOrder(tasks: KanbanTask[]): KanbanTask[];
  compareTasksInColumn(lane: LaneId, a: KanbanTask, b: KanbanTask): number;
  fold(text: string): string;
}

interface TasksLib {
  planQueuedStarts(
    tasks: KanbanTask[],
    starting: { has(id: string): boolean },
    isServerReady: (serverKey: string) => boolean,
    serverOf: (task: KanbanTask) => string,
  ): string[];
}

interface ModelsLib {
  pickModelKey(project: ProjectItem, state: ModelsState, preferredKey: string, prefs: Prefs): string;
  pickVariantFor(model: ModelOption | undefined, preferred: string | undefined, lastVariantByModel: Record<string, string>): string;
}

interface PrefsLib {
  DEFAULT_PREFS: Prefs;
  normalizePrefs(raw: unknown): Prefs;
  applyPrefsPatch(current: Prefs, patch: Partial<Prefs>): Prefs;
  prefsWithSavedSelection(current: Prefs, project: ProjectItem, modelKey: string, variant: string): Prefs;
}

interface FormatLib {
  errorText<T>(res: ServerResponse<T>): string;
  serverStateLabel(state: ServerState, health: ServerHealth | undefined, t: Translate): string;
}

interface SchemaLib {
  LOCAL_SERVER: string;
  SESSION_START_GRACE_MS: number;
  RECONCILE_AFTER_CHANGE_DELAY_S: number;
  RECONCILE_SOON_DELAY_S: number;
  RECONCILE_NEXT_DELAY_S: number;
  RECONCILE_SAFETY_DELAY_S: number;
  MINUTE_MS: number;
}

interface HttpHelper {
  encode(value: string): string;
  get<T>(url: string, serverKey: string): Promise<ServerResponse<T>>;
  sessionPath(sessionID: string, suffix?: string): string;
  locationUrl(directory: string): string;
  modelListUrl(directory?: string): string;
  modelDefaultUrl(directory?: string): string;
}

interface SessionApiRuntime {
  createSession(
    serverKey: string,
    spec: { title: string; model: { id: string; providerID: string; variant?: string }; directory: string },
  ): Promise<ServerResponse<{ data?: { id?: string } }>>;
  sendPrompt(serverKey: string, sessionID: string, text: string): Promise<ServerResponse<unknown>>;
  interruptSession(serverKey: string, sessionID: string): Promise<ServerResponse<unknown>>;
  readSession(serverKey: string, sessionID: string): Promise<ServerResponse<{ data?: ApiSession }>>;
}

interface CatalogRuntime {
  catalog: {
    servers: ServerItem[];
    serversSig: string;
    projects: ProjectItem[];
    projectsByServer: Record<string, ProjectsState>;
    orphans: Record<string, ProjectItem>;
    modelsByKey: Record<string, ModelsState>;
  };
  syncServers(): boolean;
  serverByKey(key: string): ServerItem | undefined;
  serverName(key: string): string;
  findProject(key: string): ProjectItem | undefined;
  taskServer(item: KanbanTask): string;
  anyProjectsLoading(): boolean;
  projectErrorSummary(): string;
  compareProjectsByUpdated(a: ProjectItem, b: ProjectItem): number;
  fetchServerProjects(serverKey: string, force?: boolean): Promise<ProjectsState>;
  fetchProjects(force?: boolean): Promise<ProjectItem[]>;
  loadModelsFor(project: ProjectItem, force?: boolean): Promise<ModelsState>;
  findModel(project: ProjectItem, modelKey: string): ModelOption | undefined;
  rebuildProjects(): void;
}

interface NativePickController {
  startNativeProjectPick(serverKey: string): void;
  handlePickSignal(): void;
  clearPendingPick(): void;
  isPending(): boolean;
}

interface UiKit {
  T_TITLE: UiTextProps;
  T_HEADING: UiTextProps;
  T_BODY: UiTextProps;
  T_LINE: UiTextProps;
  T_LINE_MED: UiTextProps;
  T_NOTE: UiTextProps;
  T_NOTE_MED: UiTextProps;
  T_CARD_TITLE: UiTextProps;
  T_CARD_BODY: UiTextProps;
  hairline(key: string, fill?: SemanticToken): UiNode;
  statusDot(fill: Color, size?: number): UiNode;
  letterTile(seed: string, size: number): UiNode;
  glyphTile(icon: IconName, size: number): UiNode;
  taskModelBadge(item: KanbanTask): string;
  taskProjectText(item: KanbanTask): string;
  taskMetaText(item: KanbanTask): string;
  liveInfo(item: KanbanTask, session: Session | null): { label: string; tone: SemanticToken };
  columnDefs(t: Translate): ColumnDef[];
  closeBoardButton(view: View, closeBoard: () => void): UiNode;
  variantLabel(id: string | undefined, fallback?: string): string;
  serverStateLabel(state: ServerState, health: ServerHealth | undefined): string;
}

interface HomeUi {
  buildHomeSurface(view: View, opts: RenderOpts, tasks: KanbanTask[], live: Record<string, Session | null>): UiNode;
}

interface BoardUi {
  buildBoardScreen(view: View, opts: RenderOpts, tasks: KanbanTask[], live: Record<string, Session | null>): UiNode;
}

interface ComposeUi {
  buildComposeScreen(view: View): UiNode;
}

interface ModalsUi {
  buildModalOverlay(view: View): UiNode | null;
}

interface QuickTaskAction {
  key: "run" | "retry" | "cancel-queue" | "stop";
  icon: IconName;
  helpKey: string;
  run: () => void;
}

const core = require("./lib/core.js") as CoreLib;
const tasksLib = require("./lib/tasks.js") as TasksLib;
const modelsLib = require("./lib/models.js") as ModelsLib;
const prefsLib = require("./lib/prefs.js") as PrefsLib;
const formatLib = require("./lib/format.js") as FormatLib;
const schema = require("./lib/schema.js") as SchemaLib;
const createHttp = require("./lib/http.js").createHttp as (Server: unknown) => HttpHelper;
const createSessionApi = require("./lib/session-api.js").createSessionApi as (http: HttpHelper) => SessionApiRuntime;
const createCatalog = require("./lib/catalog.js").createCatalog as (deps: Record<string, unknown>) => CatalogRuntime;
const createNativePick = require("./lib/native-pick.js").createNativePick as (
  deps: Record<string, unknown>,
) => NativePickController;
const createUiKit = require("./lib/ui-kit.js").createUiKit as (deps: Record<string, unknown>) => UiKit;
const createHomeUi = require("./lib/ui-home.js").createHomeUi as (deps: Record<string, unknown>) => HomeUi;
const createBoardUi = require("./lib/ui-board.js").createBoardUi as (deps: Record<string, unknown>) => BoardUi;
const createComposeUi = require("./lib/ui-compose.js").createComposeUi as (deps: Record<string, unknown>) => ComposeUi;
const createModalsUi = require("./lib/ui-modals.js").createModalsUi as (deps: Record<string, unknown>) => ModalsUi;

const { errorText, serverStateLabel } = formatLib;
const {
  canonicalPath,
  samePath,
  leafName,
  parseApiLocation,
  deriveTitle,
  projectKeyOf,
  modelCacheKey,
  snapshotModel,
} = core;
const {
  LOCAL_SERVER,
  SESSION_START_GRACE_MS,
  RECONCILE_AFTER_CHANGE_DELAY_S,
  RECONCILE_SOON_DELAY_S,
  RECONCILE_NEXT_DELAY_S,
  RECONCILE_SAFETY_DELAY_S,
  MINUTE_MS,
} = schema;

module.exports = plugin.defineWindow((ctx) => {
  const {
    Server,
    Servers,
    Sessions,
    Models,
    Store,
    Tabs,
    Notifications,
    Dialog,
    Layout,
    Workspace,
    System,
    Toast,
    I18n,
    App,
  } = ctx.services;
  const tr: Translate = (key, args) => I18n.T(key, args);

  const tasksStore = Store.Value<KanbanTask[]>("tasks", []);
  const prefsStore = Store.Value<Prefs>("prefs", prefsLib.DEFAULT_PREFS);
  const changed = ctx.CreateSignal();
  const titleEditor = ctx.CreateEditor("");
  const promptEditor = ctx.CreateEditor("");
  const searchEditor = ctx.CreateEditor("");
  const projectSearchEditor = ctx.CreateEditor("");
  const serverSearchEditor = ctx.CreateEditor("");
  const modelSearchEditor = ctx.CreateEditor("");
  const editors = {
    title: titleEditor,
    prompt: promptEditor,
    search: searchEditor,
    projectSearch: projectSearchEditor,
    serverSearch: serverSearchEditor,
    modelSearch: modelSearchEditor,
  };

  const form = {
    mode: "new" as FormMode,
    taskID: "",
    projectKey: "",
    modelKey: "",
    variant: "",
    saving: false,
    error: "",
    attempt: 0,
  };

  let screen: Screen = "board";
  let pickerFor: PickerFor = "form";
  let searchQuery = "";
  let filterProjectKey = "";
  let projectQuery = "";
  let projectServerScope = "";
  let serverPickerMode: ServerPickerMode = "add";
  let serverQuery = "";
  let modelQuery = "";
  let pendingDelete = "";
  let pendingClearDone = false;
  let homeCollapsed = false;
  /** Last Home directory/server, updated during slot render; renderKanban must not mutate it. */
  let homeDirectory = "";
  let homeServer = "";
  let modal: ModalId = "";
  let boardOpen = false;
  let titlebar: Contribution | null = null;
  let queueBusy = false;
  let reconcileTimer: TaskHandle | null = null;
  let reconciling = false;
  let reconcileAgain = false;
  let disposed = false;
  const starting = new Set<string>();

  const uiState = {
    get modal() {
      return modal;
    },
    set modal(value: ModalId) {
      modal = value;
    },
    get pickerFor() {
      return pickerFor;
    },
    get searchQuery() {
      return searchQuery;
    },
    get filterProjectKey() {
      return filterProjectKey;
    },
    set filterProjectKey(value: string) {
      filterProjectKey = value;
    },
    get projectQuery() {
      return projectQuery;
    },
    get projectServerScope() {
      return projectServerScope;
    },
    set projectServerScope(value: string) {
      projectServerScope = value;
    },
    get serverPickerMode() {
      return serverPickerMode;
    },
    get serverQuery() {
      return serverQuery;
    },
    get modelQuery() {
      return modelQuery;
    },
    get pendingDelete() {
      return pendingDelete;
    },
    set pendingDelete(value: string) {
      pendingDelete = value;
    },
    get pendingClearDone() {
      return pendingClearDone;
    },
    set pendingClearDone(value: boolean) {
      pendingClearDone = value;
    },
    get homeCollapsed() {
      return homeCollapsed;
    },
    set homeCollapsed(value: boolean) {
      homeCollapsed = value;
    },
    get changedVersion() {
      return changed.Version();
    },
    get form() {
      return form;
    },
    get editors() {
      return editors;
    },
  };

  function bump() {
    if (disposed) return;
    changed.Fire();
  }

  function getTasks(): KanbanTask[] {
    const list = tasksStore.Get();
    return Array.isArray(list) ? list : [];
  }

  function setTasks(next: KanbanTask[]) {
    tasksStore.Set(next);
  }

  function updateTask(id: string, update: (t: KanbanTask) => KanbanTask) {
    const list = getTasks();
    let dirty = false;
    const next = list.map((t) => {
      if (t.id !== id) return t;
      const updated = update(t);
      if (updated !== t) dirty = true;
      return updated;
    });
    if (dirty) setTasks(next);
  }

  function getPrefs(): Prefs {
    return prefsLib.normalizePrefs(prefsStore.Get());
  }

  function updatePrefs(patch: Partial<Prefs>) {
    prefsStore.Set(prefsLib.applyPrefsPatch(getPrefs(), patch));
  }

  function savePrefs(project: ProjectItem, modelKey: string, variant: string) {
    prefsStore.Set(prefsLib.prefsWithSavedSelection(getPrefs(), project, modelKey, variant));
  }

  function anyDoing(): boolean {
    return getTasks().some((t) => t.status === "doing");
  }

  function notify(kind: NoticeKind, title: string, description = "") {
    if (disposed) return;
    try {
      const variant: ToastVariant = kind === "error" ? "error" : kind === "success" ? "success" : "default";
      Toast.Show({
        title,
        description: description || undefined,
        variant,
        duration: kind === "error" ? 9 : 4,
        icon: kind === "error" ? "circle-exclamation" : kind === "success" ? "circle-check" : "info",
      });
    } catch (err) {
      console.warn("[kanban] failed to show toast", err);
    }
  }

  function syncBadge() {
    if (disposed) return;
    try {
      const count = getTasks().filter((t) => t.status === "doing" || t.status === "queued").length;
      App.SetBadge(count > 0 ? count : 0);
    } catch (err) {
      console.warn("[kanban] failed to set badge", err);
    }
  }

  function refreshTitlebar() {
    if (disposed) return;
    try {
      titlebar?.Refresh();
    } catch (err) {
      console.warn("[kanban] failed to refresh titlebar", err);
    }
  }

  function dialogIsOpen(id: string): boolean {
    try {
      return Dialog.IsOpen(id);
    } catch (err) {
      console.warn("[kanban] failed to read dialog state", err);
      return false;
    }
  }

  const http = createHttp(Server);
  const sessionApi = createSessionApi(http);
  const catalogRt = createCatalog({
    http,
    Servers,
    Models,
    tr,
    bump,
    onServerRemoved: (key: string) => {
      if (projectServerScope === key) projectServerScope = "";
    },
  });
  const {
    catalog,
    syncServers,
    serverByKey,
    serverName,
    findProject,
    taskServer,
    anyProjectsLoading,
    projectErrorSummary,
    compareProjectsByUpdated,
    fetchServerProjects,
    fetchProjects,
    loadModelsFor,
    findModel,
    rebuildProjects,
  } = catalogRt;

  function pickModelKey(project: ProjectItem, state: ModelsState, preferredKey: string): string {
    return modelsLib.pickModelKey(project, state, preferredKey, getPrefs());
  }

  function pickVariantFor(model: ModelOption | undefined, preferred?: string): string {
    return modelsLib.pickVariantFor(model, preferred, getPrefs().lastVariantByModel);
  }

  function applyModelSelection(project: ProjectItem, state: ModelsState, preferredKey: string, preferredVariant?: string) {
    const key = pickModelKey(project, state, preferredKey);
    form.modelKey = key;
    const model = state.models.find((m) => m.key === key);
    form.variant = pickVariantFor(model, preferredVariant);
  }

  function applyLoadedModelState(
    project: ProjectItem,
    state: ModelsState,
    preferredKey: string,
    preferredVariant?: string,
  ): boolean {
    if (!state.loaded) {
      form.error = state.error || tr("model.loadError");
      bump();
      return false;
    }
    applyModelSelection(project, state, preferredKey, preferredVariant);
    if (!form.modelKey) form.error = state.error || tr("form.error.noModels");
    bump();
    return true;
  }

  function finishFilterPick(key: string) {
    filterProjectKey = key;
    screen = "board";
    bump();
  }

  const nativePick = createNativePick({
    Tabs,
    Layout,
    System,
    task,
    tr,
    notify,
    catalog,
    fetchServerProjects,
    compareProjectsByUpdated,
    getPickerFor: () => pickerFor,
    setPickerFor: (value: PickerFor) => {
      pickerFor = value;
    },
    finishFilterPick,
    openBoard,
    closeBoard,
    chooseProject,
  });

  function resetBoardUi() {
    modal = "";
    pendingDelete = "";
    pendingClearDone = false;
    if (screen !== "board") {
      screen = "board";
      form.attempt++;
    }
  }

  function openBoard() {
    if (disposed) return;
    nativePick.clearPendingPick();
    if (!(boardOpen && dialogIsOpen("board"))) {
      modal = "";
      pendingDelete = "";
      pendingClearDone = false;
    }
    boardOpen = true;
    try {
      Dialog.Open("board");
    } catch (err) {
      console.warn("[kanban] failed to open Kanban dialog", err);
    }
    bump();
    refreshTitlebar();
  }

  function closeBoard() {
    boardOpen = false;
    resetBoardUi();
    try {
      Dialog.Close();
    } catch (err) {
      console.warn("[kanban] failed to close Kanban dialog", err);
    }
    bump();
    refreshTitlebar();
  }

  /** Host dismissed the dialog (Esc / click outside): resync tracked state. */
  function onBoardDismissed() {
    if (!boardOpen) return;
    boardOpen = false;
    resetBoardUi();
    bump();
    refreshTitlebar();
  }

  function composeNewFrom(surface: Surface, directory: string, server?: string) {
    if (surface === "home") openBoard();
    openComposeNew({ directory: directory || undefined, server: server || undefined });
  }

  function composeEditFrom(surface: Surface, taskID: string) {
    if (surface === "home") openBoard();
    openComposeEdit(taskID);
  }

  async function refreshCatalog(showFeedback = false) {
    if (disposed) return;
    await fetchProjects(true);
    if (disposed) return;
    if (screen === "compose") {
      const project = findProject(form.projectKey);
      if (project) {
        const state = await loadModelsFor(project, true);
        if (screen === "compose" && form.projectKey === project.key && state.loaded) {
          const current = state.models.find((m) => m.key === form.modelKey);
          if (!current) {
            applyModelSelection(project, state, form.modelKey, form.variant);
          } else if (!current.variants.some((v) => v.id === form.variant)) {
            form.variant = pickVariantFor(current, form.variant);
          }
          bump();
        }
      }
    }
    if (showFeedback) {
      const err = projectErrorSummary();
      if (err) notify("error", tr("toast.reload.failed"), err);
      else notify("success", tr("toast.reload.done"), tr("count.projects", { count: catalog.projects.length }));
    }
  }

  function closeCompose() {
    screen = "board";
    form.attempt++;
    form.error = "";
    pendingDelete = "";
    pendingClearDone = false;
    bump();
  }

  function openComposeNew(prefer?: { server?: string; directory?: string }) {
    modal = "";
    screen = "compose";
    form.mode = "new";
    form.taskID = "";
    form.projectKey = "";
    form.modelKey = "";
    form.variant = "";
    form.saving = false;
    form.error = "";
    form.attempt++;
    const attempt = form.attempt;
    pendingDelete = "";
    pendingClearDone = false;
    titleEditor.SetText("");
    promptEditor.SetText("");
    bump();

    task.spawn(async () => {
      const projects = await fetchProjects(true);
      if (disposed || attempt !== form.attempt || screen !== "compose") return;
      const prefs = getPrefs();
      let project = projects.find((p) => p.server === prefs.lastProjectServer && p.id === prefs.lastProjectID);
      const preferServer = prefer?.server || "";
      const preferDir = prefer?.directory || "";
      if (!project && preferDir) {
        project =
          (preferServer
            ? projects.find((p) => p.server === preferServer && samePath(p.path, preferDir))
            : undefined) ?? projects.find((p) => samePath(p.path, preferDir));
      }
      if (!project && homeDirectory) {
        project =
          (homeServer
            ? projects.find((p) => p.server === homeServer && samePath(p.path, homeDirectory))
            : undefined) ??
          (preferServer
            ? projects.find((p) => p.server === preferServer && samePath(p.path, homeDirectory))
            : undefined) ??
          projects.find((p) => samePath(p.path, homeDirectory));
      }
      if (!project) project = projects.find((p) => p.server === LOCAL_SERVER) ?? projects[0];
      if (!project) {
        form.error = projectErrorSummary() || tr("form.error.noProjects");
        bump();
        return;
      }
      form.projectKey = project.key;
      bump();
      const state = await loadModelsFor(project);
      if (disposed || attempt !== form.attempt || screen !== "compose" || form.projectKey !== project.key) return;
      applyLoadedModelState(project, state, "");
    });
  }

  function openComposeEdit(taskID: string) {
    const target = getTasks().find((t) => t.id === taskID);
    if (!target || target.status === "doing") return;
    const targetServer = taskServer(target);
    const targetKey = projectKeyOf(targetServer, target.projectID);
    modal = "";
    screen = "compose";
    form.mode = "edit";
    form.taskID = target.id;
    form.projectKey = targetKey;
    form.modelKey = target.model.key;
    form.variant = target.model.variant ?? "";
    form.saving = false;
    form.error = "";
    form.attempt++;
    const attempt = form.attempt;
    pendingDelete = "";
    pendingClearDone = false;
    titleEditor.SetText(target.title);
    promptEditor.SetText(target.prompt);
    bump();

    task.spawn(async () => {
      await fetchProjects(true);
      if (disposed || attempt !== form.attempt || screen !== "compose") return;
      let project = catalog.projects.find((p) => p.key === targetKey);
      if (!project) {
        project = catalog.orphans[targetKey] ?? {
          server: targetServer,
          key: targetKey,
          id: target.projectID,
          name: target.projectName,
          path: target.directory,
          updatedAt: 0,
        };
        catalog.orphans[targetKey] = project;
        bump();
      }
      const state = await loadModelsFor(project);
      if (disposed || attempt !== form.attempt || screen !== "compose") return;
      applyLoadedModelState(project, state, target.model.key, target.model.variant ?? undefined);
    });
  }

  async function saveForm(startNow: boolean) {
    if (form.saving) return;
    const title = titleEditor.Text().trim();
    const prompt = promptEditor.Text().trim();
    const project = findProject(form.projectKey);
    const projectState = project ? catalog.modelsByKey[modelCacheKey(project.server, project.path)] : undefined;
    const model = projectState?.models.find((m) => m.key === form.modelKey);

    if (!prompt) {
      form.error = tr("form.error.promptRequired");
      bump();
      return;
    }
    if (!project) {
      form.error = tr("form.error.projectRequired");
      bump();
      return;
    }
    if (!model) {
      form.error = tr("form.error.modelRequired");
      bump();
      return;
    }

    form.saving = true;
    form.error = "";
    bump();

    const variant = form.variant === "" || model.variants.some((v) => v.id === form.variant)
      ? form.variant
      : model.defaultVariant || "";
    form.variant = variant;

    const finalTitle = title || deriveTitle(prompt, tr("task.untitled"));
    const now = System.Now();
    let savedTaskID = "";
    try {
      if (form.mode === "edit") {
        const existing = getTasks().find((t) => t.id === form.taskID);
        if (!existing) {
          form.error = tr("form.error.taskMissing");
          return;
        }
        updateTask(existing.id, (t) => ({
          ...t,
          title: finalTitle,
          prompt,
          projectID: project.id,
          server: project.server,
          projectName: project.name,
          directory: project.path,
          model: snapshotModel(model, variant),
          updatedAt: now,
        }));
        savedTaskID = existing.id;
        savePrefs(project, model.key, variant);
        screen = "board";
        form.attempt++;
        bump();
        notify("success", tr("toast.task.saved"), finalTitle);
      } else {
        const created: KanbanTask = {
          id: System.RandomId(),
          title: finalTitle,
          prompt,
          projectID: project.id,
          server: project.server,
          projectName: project.name,
          directory: project.path,
          model: snapshotModel(model, variant),
          status: "todo",
          createdAt: now,
          updatedAt: now,
        };
        setTasks([created, ...getTasks()]);
        savedTaskID = created.id;
        savePrefs(project, model.key, variant);
        screen = "board";
        form.attempt++;
        bump();
        notify("success", startNow ? tr("toast.task.createdAndStarted") : tr("toast.task.created"), finalTitle);
      }
      if (startNow && savedTaskID) await startTask(savedTaskID);
    } catch (err) {
      form.error = tr("form.error.saveFailed", { detail: String(err) });
      bump();
    } finally {
      form.saving = false;
      bump();
    }
  }

  function closeModal() {
    modal = "";
    bump();
  }

  function openSettingsModal() {
    modal = "settings";
    pendingDelete = "";
    pendingClearDone = false;
    bump();
  }

  function openProjectPicker(forWhat: PickerFor) {
    nativePick.clearPendingPick();
    pickerFor = forWhat;
    projectSearchEditor.SetText("");
    projectQuery = "";
    projectServerScope = "";
    modal = "project";
    bump();
    task.spawn(async () => {
      await fetchProjects(true);
      bump();
    });
  }

  function openServerPicker(mode: ServerPickerMode) {
    nativePick.clearPendingPick();
    serverPickerMode = mode;
    serverSearchEditor.SetText("");
    serverQuery = "";
    syncServers();
    modal = "server";
    bump();
    task.spawn(async () => {
      await fetchProjects(false);
      bump();
    });
  }

  function chooseServer(serverKey: string) {
    const server = serverByKey(serverKey);
    if (!server) return;
    if (serverPickerMode === "browse") {
      projectServerScope = serverKey;
      modal = "project";
      bump();
      return;
    }
    // Local uses the OS folder dialog via Workspace.PickDirectoryAsync; remote servers must use
    // host Layout.OpenProject (native Add project UI) because their filesystem isn't local.
    if (server.isLocal) {
      task.spawn(() => pickLocalProject(serverKey));
      return;
    }
    nativePick.startNativeProjectPick(serverKey);
  }

  function addProjectError(detail: string) {
    if (pickerFor === "filter") {
      notify("error", tr("toast.addProject.failed"), detail);
      return;
    }
    form.error = tr("folder.addError", { detail });
    bump();
  }

  // Registers a folder through OpenCode's own "Add project" flow (GET /api/location, then
  // GET /api/project) instead of inventing a project id the server wouldn't know about.
  async function addProjectFromDirectory(serverKey: string, rawDir: string): Promise<boolean> {
    const server = serverByKey(serverKey);
    const path = canonicalPath((rawDir || "").trim());
    if (!server || !path) return false;
    const existing = catalog.projects.find((p) => p.server === serverKey && samePath(p.path, path));
    if (existing) {
      chooseProject(existing.key);
      return true;
    }
    let res: ServerResponse<ApiLocation>;
    try {
      res = await http.get<ApiLocation>(http.locationUrl(path), serverKey);
    } catch (err) {
      addProjectError(String(err));
      return false;
    }
    if (!res.ok || !res.json) {
      addProjectError(errorText(res));
      return false;
    }
    const info = parseApiLocation(res.json);
    const id = typeof info.project?.id === "string" ? info.project.id : "";
    const dir = canonicalPath(info.location || info.project?.canonical || info.project?.directory || path) || path;
    if (!id) {
      addProjectError(tr("folder.noProjectForDir"));
      return false;
    }
    // Re-read the server's project list to get the canonical name/path.
    await fetchServerProjects(serverKey);
    let item = catalog.projects.find((p) => p.server === serverKey && (p.id === id || samePath(p.path, dir)));
    if (!item) {
      item = {
        server: serverKey,
        key: projectKeyOf(serverKey, id),
        id,
        name: (info.project?.name && info.project.name.trim()) || leafName(dir) || dir,
        path: dir,
        updatedAt: info.project?.time?.active ?? info.project?.time?.updated ?? System.Now(),
      };
      const state = catalog.projectsByServer[serverKey];
      if (state) state.projects = [...state.projects.filter((p) => p.id !== id), item];
      else catalog.orphans[item.key] = item;
      rebuildProjects();
      bump();
    }
    chooseProject(item.key);
    return true;
  }

  async function pickLocalProject(serverKey: string) {
    const server = serverByKey(serverKey);
    if (!server) return;
    // Close the modal before opening the OS dialog (OpenCode also closes menus/dialogs first).
    modal = "";
    bump();
    let picked: string | null = null;
    try {
      picked = await Workspace.PickDirectoryAsync({ title: tr("folder.openProject") });
    } catch (err) {
      addProjectError(String(err));
      return;
    }
    if (!picked || disposed) return;
    await addProjectFromDirectory(serverKey, picked);
  }

  function chooseProject(key: string) {
    modal = "";
    if (pickerFor === "filter") {
      filterProjectKey = key;
      screen = "board";
      pendingDelete = "";
      pendingClearDone = false;
      bump();
      return;
    }
    const project = findProject(key);
    if (!project) return;
    form.projectKey = project.key;
    form.modelKey = "";
    form.variant = "";
    form.error = "";
    form.attempt++;
    const attempt = form.attempt;
    screen = "compose";
    bump();
    task.spawn(async () => {
      const state = await loadModelsFor(project);
      if (disposed || attempt !== form.attempt || screen !== "compose" || form.projectKey !== project.key) return;
      applyLoadedModelState(project, state, "");
    });
  }

  function openModelPicker() {
    const project = findProject(form.projectKey);
    if (!project) {
      form.error = tr("form.error.projectFirst");
      bump();
      return;
    }
    modelSearchEditor.SetText("");
    modelQuery = "";
    modal = "model";
    bump();
    task.spawn(async () => {
      const current = catalog.modelsByKey[modelCacheKey(project.server, project.path)];
      if (current && current.loaded) return;
      const state = await loadModelsFor(project);
      if (disposed || form.projectKey !== project.key) return;
      if (!state.loaded) {
        form.error = state.error || tr("model.loadError");
        bump();
      }
    });
  }

  function chooseModel(key: string) {
    if (!key) return;
    const project = findProject(form.projectKey);
    const model = project ? findModel(project, key) : undefined;
    form.modelKey = key;
    form.variant = pickVariantFor(model);
    form.error = "";
    modal = "";
    screen = "compose";
    bump();
  }

  function chooseVariant(variant: string) {
    form.variant = variant;
    form.error = "";
    bump();
  }

  function retryModels(project: ProjectItem) {
    task.spawn(async () => {
      await loadModelsFor(project, true);
      bump();
    });
  }

  function hasBusyConflict(taskID: string, serverKey: string, directory: string): boolean {
    return core.hasBusyConflict(getTasks(), starting, taskID, serverKey, directory, taskServer);
  }

  function queueTask(target: KanbanTask) {
    const current = getTasks().find((t) => t.id === target.id);
    if (!current || current.status === "doing" || current.status === "queued") return;
    setTasks(core.appendToQueue(getTasks(), target.id, System.Now()));
    notify("info", tr("toast.task.queued"), target.title);
  }

  function moveQueuedTask(taskID: string, delta: number) {
    const next = core.moveQueuedTask(getTasks(), taskID, delta);
    if (!next) return;
    setTasks(next);
    bump();
  }

  function autoRetryFailedTask(taskID: string): boolean {
    const limit = getPrefs().autoRetryLimit;
    if (limit <= 0) return false;
    const target = getTasks().find((t) => t.id === taskID);
    if (!target || target.status !== "failed") return false;
    const used = target.retryCount ?? 0;
    if (used >= limit) return false;
    const now = System.Now();
    const next = core.appendToQueue(getTasks(), taskID, now).map((t) =>
      t.id === taskID
        ? {
            ...t,
            retryCount: used + 1,
            sessionID: undefined,
            startedAt: undefined,
            finishedAt: undefined,
            timeoutMinutes: undefined,
            seenRunning: false,
            lastActiveAt: undefined,
          }
        : t,
    );
    setTasks(next);
    notify("info", tr("toast.task.retrying", { count: used + 1, limit }), target.title);
    processQueues();
    return true;
  }

  function processQueues() {
    if (disposed || queueBusy) return;
    queueBusy = true;
    try {
      const ids = tasksLib.planQueuedStarts(
        getTasks(),
        starting,
        (serverKey) => {
          const server = serverByKey(serverKey);
          return !!server && server.state === "ready";
        },
        taskServer,
      );
      for (const id of ids) task.spawn(() => startTask(id));
    } finally {
      queueBusy = false;
    }
  }

  function cancelQueue(taskID: string) {
    const target = getTasks().find((t) => t.id === taskID);
    if (!target || target.status !== "queued") return;
    const now = System.Now();
    updateTask(taskID, (t) =>
      t.status === "queued"
        ? { ...t, status: "todo", queuedAt: undefined, queueOrder: undefined, updatedAt: now }
        : t,
    );
    notify("info", tr("toast.task.queueCancelled"), target.title);
  }

  async function startTask(taskID: string) {
    if (disposed || starting.has(taskID)) return;
    const target = getTasks().find((t) => t.id === taskID);
    if (!target || target.status === "doing") return;
    const serverKey = taskServer(target);

    // Invariant: one running session per project (nested dirs included) per server; conflicts queue.
    if (hasBusyConflict(taskID, serverKey, target.directory)) {
      if (target.status !== "queued") queueTask(target);
      return;
    }

    const wasQueued = target.status === "queued";
    const revertQueued = () => {
      if (!wasQueued) return;
      const now = System.Now();
      updateTask(taskID, (t) =>
        t.status === "queued"
          ? { ...t, status: "todo", queuedAt: undefined, queueOrder: undefined, updatedAt: now }
          : t,
      );
    };

    syncServers();
    const server = serverByKey(serverKey);
    if (!server) {
      notify("error", tr("toast.task.startFailed"), tr("task.error.serverMissing", { server: serverKey }));
      revertQueued();
      return;
    }
    if (server.state !== "ready") {
      // Keep it queued so it starts automatically again when the server reconnects.
      const reason = serverStateLabel(server.state, server.health, tr) || tr("server.notReady");
      notify("error", tr("toast.task.startFailed"), tr("task.error.serverNotReady", { server: server.name, reason }));
      return;
    }
    // CanWrite() reflects the window's current server; for other servers, let the request report any missing permission.
    const currentServer = Servers.Current() || LOCAL_SERVER;
    if (serverKey === currentServer && !Server.CanWrite()) {
      notify("error", tr("toast.task.startFailed"), tr("task.error.serverWritePermission"));
      revertQueued();
      return;
    }

    starting.add(taskID);
    try {
      const title = (target.title || deriveTitle(target.prompt, tr("task.untitled"))).slice(0, 120);
      const modelRef: { id: string; providerID: string; variant?: string } = {
        id: target.model.modelID,
        providerID: target.model.providerID,
      };
      if (target.model.variant) modelRef.variant = target.model.variant;
      const created = await sessionApi.createSession(serverKey, {
        title,
        model: modelRef,
        directory: target.directory,
      });
      const sessionID = created.ok && created.json?.data?.id ? created.json.data.id : "";
      if (!sessionID) {
        notify("error", tr("toast.session.createFailed"), errorText(created));
        revertQueued();
        return;
      }

      // The task may have been deleted while waiting for session creation: stop the session just created.
      if (!getTasks().some((t) => t.id === taskID)) {
        try {
          await sessionApi.interruptSession(serverKey, sessionID);
        } catch (err) {
          console.warn("[kanban] failed to stop session of deleted task", err);
        }
        return;
      }

      const now = System.Now();
      const timeoutMinutes = getPrefs().timeoutMinutes;
      updateTask(taskID, (t) => ({
        ...t,
        status: "doing",
        server: serverKey,
        sessionID,
        startedAt: now,
        finishedAt: undefined,
        queuedAt: undefined,
        queueOrder: undefined,
        error: undefined,
        seenRunning: false,
        lastActiveAt: undefined,
        retryCount: wasQueued ? (t.retryCount ?? 0) : 0,
        timeoutMinutes: timeoutMinutes > 0 ? timeoutMinutes : undefined,
        updatedAt: now,
      }));

      try {
        Sessions.SetOwner(sessionID, { badge: "Kanban", hideFromList: false });
      } catch (err) {
        console.warn("[kanban] failed to set session owner label", err);
      }

      let sent: ServerResponse<unknown>;
      try {
        sent = await sessionApi.sendPrompt(serverKey, sessionID, target.prompt);
      } catch (err) {
        sent = { ok: false, status: 0, text: String(err) };
      }

      if (!sent.ok) {
        const reason = errorText(sent);
        const failedAt = System.Now();
        updateTask(taskID, (t) =>
          t.sessionID === sessionID
            ? {
                ...t,
                status: "failed",
                error: tr("task.error.promptFailed", { reason }),
                finishedAt: failedAt,
                queuedAt: undefined,
                queueOrder: undefined,
                timeoutMinutes: undefined,
                updatedAt: failedAt,
              }
            : t,
        );
        if (!autoRetryFailedTask(taskID)) notify("error", tr("toast.prompt.sendFailed"), reason);
        return;
      }

      requestReconcile(1.0);
    } catch (err) {
      notify("error", tr("toast.task.startFailed"), String(err));
      revertQueued();
    } finally {
      starting.delete(taskID);
      // If the task just failed before it could run, the project's queue may be able to advance.
      processQueues();
    }
  }

  async function stopTask(taskID: string) {
    const target = getTasks().find((t) => t.id === taskID);
    if (!target || target.status !== "doing" || !target.sessionID) return;
    try {
      const res = await sessionApi.interruptSession(taskServer(target), target.sessionID);
      if (!res.ok) {
        notify("error", tr("toast.session.stopFailed"), errorText(res));
        return;
      }
      notify("info", tr("toast.task.stopRequested"), target.title);
      requestReconcile(RECONCILE_SOON_DELAY_S);
    } catch (err) {
      notify("error", tr("toast.session.stopFailed"), String(err));
    }
  }

  function askDelete(taskID: string) {
    pendingDelete = pendingDelete === taskID ? "" : taskID;
    pendingClearDone = false;
    bump();
  }

  function clearDoneTasks(items: KanbanTask[]) {
    const ids = new Set(items.filter((t) => t.status === "done" || t.status === "failed").map((t) => t.id));
    pendingClearDone = false;
    const before = getTasks();
    const next = before.filter((t) => !ids.has(t.id));
    const removed = before.length - next.length;
    if (!removed) {
      bump();
      return;
    }
    setTasks(next);
    notify("info", tr("toast.task.cleared", { count: removed }));
  }

  async function deleteTask(taskID: string) {
    const target = getTasks().find((t) => t.id === taskID);
    if (!target) return;
    pendingDelete = "";
    // Running task: stop the session first so it doesn't hold the project "lock" for the queue.
    if (target.status === "doing" && target.sessionID) {
      try {
        await sessionApi.interruptSession(taskServer(target), target.sessionID);
      } catch (err) {
        console.warn("[kanban] failed to stop session while deleting task", err);
      }
    }
    setTasks(getTasks().filter((t) => t.id !== taskID));
    notify("info", tr("toast.task.deleted"), target.title);
    processQueues();
  }

  function openSession(target: KanbanTask) {
    if (!target.sessionID) return;
    let tab: unknown = null;
    try {
      tab = Tabs.Open({ server: taskServer(target), sessionId: target.sessionID, focus: true });
    } catch (err) {
      console.warn("[kanban] failed to open session", err);
    }
    if (!tab) notify("error", tr("toast.session.openFailed"), tr("task.error.sessionOpenFailed"));
  }

  function dropOnLane(lane: LaneId, data?: string) {
    const id = data ?? "";
    const target = getTasks().find((t) => t.id === id);
    if (!target) return;
    if (lane === "doing") {
      if (target.status !== "doing") task.spawn(() => startTask(target.id));
      return;
    }
    if (target.status === "doing") return;
    if (lane === "queued") {
      queueTask(target);
      return;
    }
    const now = System.Now();
    if (lane === "todo") {
      if (target.status === "todo") return;
      updateTask(target.id, (t) =>
        t.status === "todo"
          ? t
          : {
              ...t,
              status: "todo",
              queuedAt: undefined,
              queueOrder: undefined,
              error: undefined,
              finishedAt: undefined,
              updatedAt: now,
            },
      );
      return;
    }
    if (target.status === "done" || target.status === "queued") return;
    updateTask(target.id, (t) =>
      t.status === "done"
        ? t
        : {
            ...t,
            status: "done",
            queuedAt: undefined,
            queueOrder: undefined,
            error: undefined,
            finishedAt: now,
            updatedAt: now,
          },
    );
  }

  function requestReconcile(delaySeconds = 1.5) {
    if (disposed) return;
    if (reconciling) {
      reconcileAgain = true;
      return;
    }
    if (reconcileTimer) return;
    reconcileTimer = task.delay(delaySeconds, () => {
      reconcileTimer = null;
      task.spawn(reconcile);
    });
  }

  function finishTask(taskID: string, sessionID: string, status: "done" | "failed" | "todo", error?: string) {
    const now = System.Now();
    let finished: KanbanTask | undefined;
    const next = getTasks().map((t) => {
      if (t.id !== taskID || t.status !== "doing" || t.sessionID !== sessionID) return t;
      finished =
        status === "todo"
          ? {
              ...t,
              status,
              queuedAt: undefined,
              queueOrder: undefined,
              error: undefined,
              finishedAt: undefined,
              timeoutMinutes: undefined,
              retryCount: 0,
              updatedAt: now,
            }
          : {
              ...t,
              status,
              queuedAt: undefined,
              queueOrder: undefined,
              error,
              finishedAt: now,
              timeoutMinutes: undefined,
              retryCount: status === "done" ? 0 : (t.retryCount ?? 0),
              updatedAt: now,
            };
      return finished;
    });
    if (!finished) return;
    setTasks(next);
    if (status === "failed" && autoRetryFailedTask(finished.id)) return;

    try {
      if (status === "todo") {
        notify("info", tr("toast.task.stopped"), finished.title);
      } else if (status === "done") {
        const title = tr("toast.task.done");
        notify("success", title, finished.title);
        Notifications.Notify({
          id: `opencode-kanban:done:${sessionID}`,
          title: tr("notify.task.done"),
          body: finished.title,
          sessionId: sessionID,
          server: taskServer(finished),
          sound: true,
        });
        App.Announce(tr("announce.taskDone", { title, task: finished.title }), "polite");
      } else {
        const title = tr("toast.task.failed");
        const body = error ? tr("task.failedBody", { title: finished.title, error }) : finished.title;
        notify("error", title, body);
        Notifications.Notify({
          id: `opencode-kanban:failed:${sessionID}`,
          title: tr("notify.task.failed"),
          body,
          sessionId: sessionID,
          server: taskServer(finished),
          variant: "error",
          sound: true,
        });
        App.Announce(tr("announce.taskFailed", { title, task: body }), "assertive");
      }
    } catch (err) {
      console.warn("[kanban] failed to send notification", err);
    }
  }

  function sessionIsRunning(session: Session): boolean {
    return !!(
      session.busy ||
      session.status === "busy" ||
      session.status === "waiting-permission" ||
      session.status === "waiting-question"
    );
  }

  async function reconcile() {
    if (disposed) return;
    if (reconciling) {
      reconcileAgain = true;
      return;
    }
    reconciling = true;
    try {
      const doing = getTasks().filter((t) => t.status === "doing" && !!t.sessionID);
      if (!doing.length) return;
      syncServers();

      const now = System.Now();
      for (const item of doing) {
        const serverKey = taskServer(item);
        const server = serverByKey(serverKey);
        if (!server || server.state !== "ready") continue;
        const sid = item.sessionID as string;

        // Live status comes from the host Sessions service (Sessions.Changed wakes reconcile);
        // don't poll /api/session/active.
        const session = Sessions.Get(sid, serverKey) ?? null;
        const cur = getTasks().find((x) => x.id === item.id);
        if (!cur || cur.status !== "doing" || cur.sessionID !== sid) continue;

        // Task timeout: stop the session and mark the task failed so the project queue can move on.
        if (cur.timeoutMinutes && cur.startedAt && now - cur.startedAt >= cur.timeoutMinutes * MINUTE_MS) {
          try {
            await sessionApi.interruptSession(serverKey, sid);
          } catch (err) {
            console.warn("[kanban] failed to interrupt timed out session", err);
          }
          const latestAfterTimeout = getTasks().find((x) => x.id === item.id);
          if (latestAfterTimeout && latestAfterTimeout.status === "doing" && latestAfterTimeout.sessionID === sid) {
            finishTask(item.id, sid, "failed", tr("task.error.timeout", { minutes: cur.timeoutMinutes }));
          }
          continue;
        }

        if (session && sessionIsRunning(session)) {
          if (!cur.seenRunning) {
            updateTask(item.id, (x) =>
              x.status === "doing" && x.sessionID === sid ? { ...x, seenRunning: true, lastActiveAt: now } : x,
            );
          }
          continue;
        }

        // Session stopped (or host hasn't seen it): fetch the final outcome from the server once.
        let infoRes: ServerResponse<{ data?: ApiSession }> | null = null;
        try {
          infoRes = await sessionApi.readSession(serverKey, sid);
        } catch (err) {
          console.warn("[kanban] failed to read session", err);
        }
        const latest = getTasks().find((x) => x.id === item.id);
        if (!latest || latest.status !== "doing" || latest.sessionID !== sid) continue;

        if (infoRes) {
          if (infoRes.status === 404) {
            finishTask(item.id, sid, "failed", tr("task.error.sessionMissing"));
            continue;
          }
          if (infoRes.ok) {
            const info = infoRes.json?.data;
            const outcome = info?.outcome;
            if (outcome === "failed") {
              finishTask(item.id, sid, "failed", tr("task.error.agentFailed"));
              continue;
            }
            if (outcome === "interrupted") {
              finishTask(item.id, sid, "todo");
              continue;
            }
            if (outcome === "succeeded") {
              finishTask(item.id, sid, "done");
              continue;
            }
            const hasRun = !!(info?.time?.busy || info?.time?.idle) || !!latest.seenRunning;
            if (!hasRun) {
              if (now - (latest.startedAt ?? latest.updatedAt ?? now) < SESSION_START_GRACE_MS) continue;
              finishTask(item.id, sid, "failed", tr("task.error.sessionNotStarted"));
              continue;
            }
            finishTask(item.id, sid, "done");
            continue;
          }
        }

        // REST read failed: fall back to the host Session state if available.
        const latestSession = Sessions.Get(sid, serverKey) ?? session;
        if (!latestSession) continue;
        if (latestSession.status === "error" || latestSession.lastErrorStatus) {
          finishTask(item.id, sid, "failed", tr("task.error.agentFailed"));
          continue;
        }
        const hasRun = !!latest.seenRunning || !!latestSession.updated || (latestSession.messages ?? 0) > 0;
        if (!hasRun) {
          if (now - (latest.startedAt ?? latest.updatedAt ?? now) < SESSION_START_GRACE_MS) continue;
          finishTask(item.id, sid, "failed", tr("task.error.sessionNotStarted"));
          continue;
        }
        finishTask(item.id, sid, "done");
      }
    } catch (err) {
      console.warn("[kanban] reconcile failed", err);
    } finally {
      reconciling = false;
      const again = reconcileAgain;
      reconcileAgain = false;
      // Sparser safety net: Sessions.Changed already wakes reconcile as soon as a session changes.
      if (!disposed && anyDoing()) {
        requestReconcile(again ? RECONCILE_NEXT_DELAY_S : RECONCILE_SAFETY_DELAY_S);
      }
    }
  }

  function quickTaskAction(item: KanbanTask, surface: "home" | "card"): QuickTaskAction | null {
    const home = surface === "home";
    if (item.status === "todo" || (item.status === "done" && !item.sessionID)) {
      return {
        key: "run",
        icon: "arrow-right",
        helpKey: home ? "action.runTask" : "card.runHelp",
        run: () => task.spawn(() => startTask(item.id)),
      };
    }
    if (item.status === "queued") {
      return {
        key: "cancel-queue",
        icon: "xmark-small",
        helpKey: home ? "action.cancelQueue" : "card.cancelQueueHelp",
        run: () => cancelQueue(item.id),
      };
    }
    if (item.status === "doing") {
      return {
        key: "stop",
        icon: "stop",
        helpKey: home ? "action.stopTask" : "card.stopHelp",
        run: () => task.spawn(() => stopTask(item.id)),
      };
    }
    if (item.status === "failed" || (item.status === "done" && item.sessionID)) {
      return {
        key: item.status === "failed" && home ? "run" : "retry",
        icon: "refresh",
        helpKey: home ? "action.runAgain" : "card.retryHelp",
        run: () => task.spawn(() => startTask(item.id)),
      };
    }
    return null;
  }

  const uiKit = createUiKit({ ui, tr, taskServer, serverName });
  const homeUi = createHomeUi({
    ui,
    tr,
    I18n,
    kit: uiKit,
    core,
    task,
    state: uiState,
    actions: { bump, openBoard, openSession, composeEditFrom, composeNewFrom, refreshCatalog, quickTaskAction },
  });
  const boardUi = createBoardUi({
    ui,
    tr,
    I18n,
    kit: uiKit,
    core,
    task,
    state: uiState,
    catalog: { findProject, serverName, taskServer },
    actions: {
      bump,
      closeBoard,
      openProjectPicker,
      openSettingsModal,
      refreshCatalog,
      composeNewFrom,
      composeEditFrom,
      openSession,
      moveQueuedTask,
      quickTaskAction,
      askDelete,
      deleteTask,
      clearDoneTasks,
      dropOnLane,
      getHomeContext: () => ({ directory: homeDirectory, server: homeServer }),
    },
  });
  const composeUi = createComposeUi({
    ui,
    tr,
    task,
    kit: uiKit,
    state: uiState,
    catalog: { findProject, serverName, anyProjectsLoading, projectErrorSummary, catalogState: catalog },
    actions: { closeBoard, closeCompose, saveForm, openProjectPicker, openModelPicker, chooseVariant },
  });
  const modalsUi = createModalsUi({
    ui,
    tr,
    I18n,
    kit: uiKit,
    core,
    task,
    state: uiState,
    catalog: {
      catalogState: catalog,
      serverByKey,
      serverName,
      findProject,
      anyProjectsLoading,
      projectErrorSummary,
      compareProjectsByUpdated,
    },
    prefs: { getPrefs },
    actions: {
      bump,
      closeModal,
      chooseProject,
      openServerPicker,
      chooseServer,
      chooseModel,
      retryModels,
      refreshCatalog,
      updatePrefs,
      encode: http.encode,
    },
  });

  function buildSurface(
    view: View,
    opts: RenderOpts,
    tasks: KanbanTask[],
    live: Record<string, Session | null>,
  ): UiNode {
    if (opts.surface === "home") return homeUi.buildHomeSurface(view, opts, tasks, live);

    const inner: UiNode =
      screen === "compose" ? composeUi.buildComposeScreen(view) : boardUi.buildBoardScreen(view, opts, tasks, live);

    // Host Dialog already draws the frame/overlay; picker modals must stay inside the dialog body.
    return ui.col({ key: "dialog-root", w: "full", h: "full", fill: "bg-base", gap: 0 }, [
      inner,
      modalsUi.buildModalOverlay(view),
    ]);
  }

  function renderKanban(view: View, opts: RenderOpts): UiNode | null {
    const tasks = getTasks();
    const live: Record<string, Session | null> = {};
    const liveKey: string[] = [];
    for (const item of tasks) {
      if (item.status === "doing" && item.sessionID) {
        const session = Sessions.Get(item.sessionID, taskServer(item)) ?? null;
        live[item.id] = session;
        liveKey.push(
          session
            ? `${item.id}:${session.version}:${session.messagesVersion}:${session.busy ? 1 : 0}:${session.status ?? ""}:${session.lastErrorStatus ?? 0}`
            : `${item.id}:none`,
        );
      }
    }

    const version = [
      tasksStore.Version(),
      changed.Version(),
      screen,
      searchQuery,
      filterProjectKey,
      pendingDelete,
      pendingClearDone ? 1 : 0,
      form.variant,
      modal,
      pickerFor,
      projectQuery,
      projectServerScope,
      `${serverPickerMode}|${serverQuery}`,
      modelQuery,
      I18n.Locale().id,
      homeCollapsed ? 1 : 0,
      opts.surface,
      opts.directory,
      opts.server,
      // Editors own text/selection/focus; the host only rebuilds a memoized subtree when its version changes.
      [
        titleEditor.Version(),
        promptEditor.Version(),
        searchEditor.Version(),
        projectSearchEditor.Version(),
        serverSearchEditor.Version(),
        modelSearchEditor.Version(),
      ].join(":"),
      liveKey.join(","),
    ].join("|");

    return view.Memo(`kanban-${opts.surface}`, version, () => buildSurface(view, opts, tasks, live));
  }

  // Host fullscreen dialog, not a floating window: stays fixed in the OpenCode window and inherits frame/overlay/Esc.
  ctx.AddDialog({
    id: "board",
    title: tr("title.base"),
    size: "fullscreen",
    radius: 12,
    render: (view) => {
      if (!boardOpen) return null;
      return renderKanban(view, { surface: "dialog", directory: "", server: "" });
    },
    onDismiss: () => onBoardDismissed(),
  });

  ctx.AddSlot({
    id: "home-kanban",
    at: "home.main",
    order: 30,
    render: (view, props) => {
      const directory = props.directory ?? "";
      const server = props.server ?? "";
      // Remember the latest Home context for the "+ New task" button in the dialog and the new-task command.
      if (directory) homeDirectory = directory;
      if (server) homeServer = server;
      return renderKanban(view, { surface: "home", directory, server });
    },
  });

  titlebar = ctx.AddTitlebarItem({
    id: "toggle",
    alwaysInTitlebar: true,
    show: () => ({
      icon: "checklist",
      label: "Kanban",
      title: tr("titlebar.toggle"),
      pressed: boardOpen && dialogIsOpen("board"),
    }),
    run: () => openBoard(),
  });

  ctx.AddCommand({
    id: "open",
    title: tr("command.open.title"),
    description: tr("command.open.description"),
    group: "Kanban",
    slash: { name: "kanban" },
    run: () => openBoard(),
  });

  ctx.AddCommand({
    id: "new-task",
    title: tr("command.newTask.title"),
    description: tr("command.newTask.description"),
    group: "Kanban",
    run: () => {
      openBoard();
      const routed = Sessions.Routed();
      openComposeNew({
        server: homeServer || routed?.serverId || undefined,
        directory: homeDirectory || routed?.directory || undefined,
      });
    },
  });

  ctx.Disposing.Connect(() => {
    disposed = true;
    nativePick.clearPendingPick();
    if (reconcileTimer) {
      task.cancel(reconcileTimer);
      reconcileTimer = null;
    }
    try {
      App.SetBadge(0);
    } catch (err) {
      console.warn("[kanban] failed to clear badge on dispose", err);
    }
  });

  tasksStore.Changed.Connect(() => {
    bump();
    refreshTitlebar();
    syncBadge();
    processQueues();
    if (anyDoing()) requestReconcile(RECONCILE_AFTER_CHANGE_DELAY_S);
  });

  prefsStore.Changed.Connect(() => {
    bump();
  });

  I18n.Changed.Connect(() => {
    bump();
    refreshTitlebar();
  });

  Models.Changed.Connect(() => {
    task.spawn(async () => {
      if (disposed) return;
      if (screen === "compose") {
        const project = findProject(form.projectKey);
        if (project) await loadModelsFor(project, true);
      }
      bump();
    });
  });

  Sessions.Changed.Connect((session) => {
    if (!session) return;
    const mine = getTasks().some(
      (t) =>
        t.status === "doing" &&
        t.sessionID === session.id &&
        (!session.serverId || taskServer(t) === session.serverId),
    );
    if (mine) {
      bump();
      requestReconcile(RECONCILE_AFTER_CHANGE_DELAY_S);
    }
  });

  Servers.Changed.Connect(() => {
    task.spawn(async () => {
      if (disposed) return;
      const changedServers = syncServers();
      if (!changedServers) return;
      await fetchProjects(false);
      if (disposed) return;
      // Host just switched to the server selected in the "Open project" dialog: check for the new project.
      if (nativePick.isPending()) nativePick.handlePickSignal();
      processQueues();
      if (anyDoing()) requestReconcile(RECONCILE_SOON_DELAY_S);
      bump();
    });
  });

  // Native "Open project" opens a draft tab when a folder is picked: absorb it on tab changes.
  Tabs.Changed.Connect(() => {
    if (nativePick.isPending()) nativePick.handlePickSignal();
  });

  App.RouteChanged.Connect(() => {
    if (nativePick.isPending()) nativePick.handlePickSignal();
  });

  searchEditor.Changed.Connect((text) => {
    searchQuery = text.trim();
    bump();
  });

  projectSearchEditor.Changed.Connect((text) => {
    projectQuery = text.trim();
    bump();
  });

  serverSearchEditor.Changed.Connect((text) => {
    serverQuery = text.trim();
    bump();
  });

  modelSearchEditor.Changed.Connect((text) => {
    modelQuery = text.trim();
    bump();
  });

  Server.Connected.Connect((connected) => {
    if (!connected) return;
    task.spawn(async () => {
      await refreshCatalog(false);
      if (disposed) return;
      processQueues();
      if (anyDoing()) requestReconcile(RECONCILE_SOON_DELAY_S);
    });
  });

  task.spawn(async () => {
    await refreshCatalog(false);
    if (disposed) return;
    processQueues();
    syncBadge();
    if (anyDoing()) requestReconcile(RECONCILE_SOON_DELAY_S);
  });
});
