import plugin from "@opencode/plugin";
import ui from "@opencode/ui";

// ---------------------------------------------------------------------------
// Kanban cho OpenCode Desktop
// - Dialog Kanban cố định trong cửa sổ OpenCode (host Dialog, size fullscreen)
// - Thẻ Kanban trên trang Home (slot home.main)
// - Task gồm: prompt, tiêu đề, project, model, effort (variant của model)
// - Chạy task = tạo session trong project đã chọn với model + effort rồi gửi prompt
// - Mỗi project chỉ chạy một task tại một thời điểm; task khác xếp hàng "Đang chờ"
// ---------------------------------------------------------------------------

type TaskStatus = "todo" | "queued" | "doing" | "done" | "failed";
type LaneId = "todo" | "queued" | "doing" | "done";
type FormMode = "new" | "edit";
type Surface = "dialog" | "home";
type Screen = "board" | "compose";
type PickerFor = "form" | "filter";
type ServerPickerMode = "add" | "browse";
type ModalId = "" | "project" | "server" | "model";
type NoticeKind = "info" | "success" | "error";
type Translate = (key: string, args?: Record<string, any>) => string;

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
  /** Effort/variant id của model; rỗng = mặc định của model. */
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
  /** Server key (ServerInfo.key). Task cũ chưa lưu trường này được coi là "local". */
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
  createdAt: number;
  updatedAt: number;
  /** Đã từng thấy session ở trạng thái running (tránh chốt "xong" quá sớm). */
  seenRunning?: boolean;
  lastActiveAt?: number;
}

interface Prefs {
  lastProjectID: string;
  lastProjectServer: string;
  lastModelByProject: Record<string, string>;
  lastVariantByModel: Record<string, string>;
}

interface ProjectItem {
  /** Server key (ServerInfo.key): "local" hoặc "ssh:<id>"... */
  server: string;
  /** Khoá duy nhất toàn cục: `${server}\n${id}`. */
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
  /** Server key của Home (chỉ có ở surface "home"). */
  server: string;
}

interface TabSnapshot {
  id: string;
  kind: "session" | "draft";
  server: string;
  directory: string;
  active: boolean;
}

/** Lần thêm project trên server từ xa qua hộp thoại "Open project" gốc của OpenCode. */
interface PendingProjectPick {
  server: string;
  forWhat: PickerFor;
  /** id -> updatedAt của các project đã biết trước khi mở hộp thoại (null nếu chưa tải xong). */
  before: Record<string, number> | null;
  /** Ảnh chụp tab trước khi mở hộp thoại, để nhận ra draft tab host tự mở khi chọn thư mục. */
  beforeTabs: TabSnapshot[];
  /** Tab đang active trước khi mở hộp thoại (để trả lại sau khi đóng draft tab host tự mở). */
  prevActiveTab: string;
  /** Thư mục của draft tab vừa phát hiện (đúng thư mục người dùng chọn). */
  draftDir: string;
  /** Id draft tab đã xử lý (đóng nếu là tab mới) — tránh xử lý lặp. */
  draftId: string;
  checks: number;
  token: number;
  timer: TaskHandle | null;
  startedAt: number;
}

interface ApiProject {
  id?: string;
  canonical?: string;
  name?: string;
  vcs?: string;
  time?: { created?: number; updated?: number; active?: number };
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

interface ApiModel {
  id?: string;
  modelID?: string;
  providerID?: string;
  name?: string;
  type?: string;
  enabled?: boolean;
  status?: string;
  variants?: Array<{ id?: string }>;
  experimental?: { defaultVariant?: string; speed?: boolean };
}

interface ApiSession {
  id?: string;
  outcome?: string;
  time?: { created?: number; updated?: number; busy?: number; idle?: number };
}

const DRAG_GROUP = "opencode-kanban-card";
const DEFAULT_VARIANT_ID = "__default__";
const LOCAL_SERVER = "local";
const DEFAULT_PREFS: Prefs = {
  lastProjectID: "",
  lastProjectServer: LOCAL_SERVER,
  lastModelByProject: {},
  lastVariantByModel: {},
};

function columnDefs(t: Translate): ColumnDef[] {
  return [
    { id: "todo", title: t("column.todo"), dot: "icon-weaker", emptyIcon: "task", emptyText: t("column.todo.empty") },
    { id: "queued", title: t("column.queued"), dot: "status-info", emptyIcon: "clock", emptyText: t("column.queued.empty") },
    { id: "doing", title: t("column.doing"), dot: "status-warning", emptyIcon: "status-active", emptyText: t("column.doing.empty") },
    { id: "done", title: t("column.done"), dot: "status-success", emptyIcon: "circle-check", emptyText: t("column.done.empty") },
  ];
}

const VARIANT_LABELS: Record<string, string> = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "XHigh",
  max: "Max",
};

// ------------------------------- helpers -----------------------------------

function modelKeyOf(providerID: string, modelID: string): string {
  return `${providerID}::${modelID}`;
}

function projectKeyOf(server: string, id: string): string {
  return `${server}\n${id}`;
}

function modelCacheKey(server: string, directory: string): string {
  return `${server}\n${directory}`;
}

function serverStateLabel(state: ServerState, health: ServerHealth | undefined, t: Translate): string {
  if (state === "starting") return t("server.state.starting");
  if (state === "auth") return t("server.state.auth");
  if (state === "incompatible") return t("server.state.incompatible");
  if (state === "failed") return t("server.state.failed");
  if (state !== "ready") return t("server.state.stopped");
  if (health?.incompatible) return t("server.state.incompatible");
  if (health?.checking) return t("server.state.checking");
  if (health && !health.healthy) return t("server.state.unhealthy");
  return "";
}

// --- Chuẩn hoá đường dẫn khi thêm project local (theo cách OpenCode Desktop) -----------------
// Nguồn: packages/desktop/features/projects/src/remote_picker/paths.rs (canonical path).
// Bộ chọn thư mục trên server từ xa do chính OpenCode lo (`Layout.OpenProject`).

function isWindowsDrivePath(path: string): boolean {
  return path.length >= 2 && /^[a-zA-Z]:/.test(path);
}

function isWindowsStylePath(path: string, home = ""): boolean {
  return (
    isWindowsDrivePath(path) ||
    isWindowsDrivePath(home) ||
    path.startsWith("//") ||
    path.includes("\\")
  );
}

/** Forward slash, gộp các dấu "/" liên tiếp (giữ cặp "//" đầu UNC); drive trần "C:" thành "C:/". */
function normalizePickerPath(input: string): string {
  const value = (input || "").replace(/\\/g, "/");
  const collapse = (s: string): string => {
    let out = "";
    for (const ch of s) {
      if (!(ch === "/" && out.endsWith("/"))) out += ch;
    }
    return out;
  };
  let out = value.startsWith("//") && !value.startsWith("///") ? `//${collapse(value.slice(2))}` : collapse(value);
  if (/^[a-zA-Z]:$/.test(out)) out += "/";
  return out;
}

/** Gốc đường dẫn: "//server/share", "/", "C:/" hoặc "" (tương đối). */
function pickerRoot(input: string): string {
  const value = normalizePickerPath(input);
  if (value.startsWith("//")) {
    const parts = value.slice(2).split("/");
    return parts[0] && parts[1] ? `//${parts[0]}/${parts[1]}` : "//";
  }
  if (value.startsWith("/")) return "/";
  if (/^[a-zA-Z]:\//.test(value)) return value.slice(0, 3);
  return "";
}

/** canonicalPickerPath: forward slash, bỏ "." và gộp "..". */
function canonicalPickerPath(input: string): string {
  const value = normalizePickerPath(input);
  if (!value) return "";
  const root = pickerRoot(value);
  const out: string[] = [];
  for (const part of value.slice(root.length).split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  if (!out.length) return root;
  const prefix = root ? (root.endsWith("/") ? root : `${root}/`) : "";
  return prefix + out.join("/");
}

/** So sánh đường dẫn kiểu OpenCode: Windows không phân biệt hoa thường. */
function samePickerPath(a: string, b: string): boolean {
  const x = canonicalPickerPath(a);
  const y = canonicalPickerPath(b);
  if (x === y) return true;
  if (!isWindowsStylePath(x) && !isWindowsStylePath(y)) return false;
  return x.toLowerCase() === y.toLowerCase();
}

/** Đọc phản hồi GET /api/location (chấp nhận cả dạng phẳng lẫn bọc trong `data`). */
function parseApiLocation(raw: ApiLocation | undefined): {
  location: string;
  projectDirectory: string;
  project?: ApiLocationProject;
} {
  let root: ApiLocation | undefined = raw;
  if (root && root.data && typeof root.data === "object" && !root.directory && !root.project) {
    root = root.data;
  }
  const location = typeof root?.directory === "string" ? root.directory.trim() : "";
  const project = root?.project && typeof root.project === "object" ? root.project : undefined;
  const projectDirectory =
    (typeof project?.directory === "string" && project.directory.trim()) ||
    (typeof project?.canonical === "string" && project.canonical.trim()) ||
    "";
  return { location, projectDirectory, project };
}

function variantLabel(id: string | undefined, fallback = "Default"): string {
  if (!id) return fallback;
  return VARIANT_LABELS[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
}

function stripModel(model: TaskModel, variant: string): TaskModel {
  const clean = variant || "";
  return {
    key: model.key,
    providerID: model.providerID,
    modelID: model.modelID,
    name: model.name,
    providerName: model.providerName,
    variant: clean,
    variantName: clean ? variantLabel(clean) : undefined,
  };
}

function pathsOverlap(a: string, b: string): boolean {
  const x = normPath(a);
  const y = normPath(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`);
}

function leafName(path: string): string {
  const parts = path.split(/[\\/]+/).filter((part) => part.length > 0);
  const last = parts.length ? parts[parts.length - 1] : "";
  if (!last || /^[a-zA-Z]:$/.test(last)) return "";
  return last;
}

/** Chuẩn hoá để so khớp đường dẫn: chỉ không phân biệt hoa thường với đường dẫn kiểu Windows. */
function normPath(path: string): string {
  const clean = (path || "").replace(/\\/g, "/").replace(/\/+$/, "");
  return isWindowsStylePath(path || "") ? clean.toLowerCase() : clean;
}

function samePath(a: string, b: string): boolean {
  const x = normPath(a);
  const y = normPath(b);
  return !!x && x === y;
}

function deriveTitle(prompt: string, fallback = "Task"): string {
  const firstLine =
    prompt
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? fallback;
  return firstLine.length > 64 ? `${firstLine.slice(0, 61)}...` : firstLine;
}

function previewText(prompt: string): string {
  const flat = prompt.replace(/\s+/g, " ").trim();
  return flat.length > 240 ? `${flat.slice(0, 237)}...` : flat;
}

function fold(text: string): string {
  let out = (text || "").replace(/[đĐ]/g, "d");
  try {
    out = out.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  } catch {
    // Môi trường không hỗ trợ normalize: so khớp không dấu cơ bản.
  }
  return out.toLowerCase();
}

function initialOf(text: string): string {
  const trimmed = (text || "").trim();
  if (!trimmed) return "?";
  return Array.from(trimmed)[0].toUpperCase();
}

function errorText(res: ServerResponse<any>): string {
  if (res.error) return res.error;
  const raw = (res.text ?? "").trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const detail = parsed?.error ?? parsed?.message ?? parsed?.data?.message;
      if (detail) return typeof detail === "string" ? detail : JSON.stringify(detail);
      if (parsed?.data?.error) return String(parsed.data.error);
    } catch {
      // body không phải JSON
    }
    return raw.length > 240 ? `${raw.slice(0, 237)}...` : raw;
  }
  return `HTTP ${res.status}`;
}

function normalizeModels(
  raw: ApiModel[],
  infoOf: (providerID: string, modelID: string) => ModelInfo,
  t: Translate,
): ModelOption[] {
  const seen = new Set<string>();
  const out: ModelOption[] = [];
  const defaultLabel = t("variant.default");
  for (const m of raw) {
    if (!m || typeof m.providerID !== "string" || m.enabled === false) continue;
    if (m.type && m.type !== "chat") continue;
    const modelID =
      typeof m.modelID === "string" && m.modelID ? m.modelID : typeof m.id === "string" ? m.id : "";
    if (!modelID) continue;
    const key = modelKeyOf(m.providerID, modelID);
    if (seen.has(key)) continue;
    seen.add(key);
    // Tên model/provider lấy từ catalog của host (Models.Get); API server chỉ bổ sung tên dự phòng.
    const info = infoOf(m.providerID, modelID) ?? {};
    const providerName = (info.providerName && info.providerName.trim()) || m.providerID;
    const name = (m.name && m.name.trim()) || (info.modelName && info.modelName.trim()) || modelID;
    const variants: VariantOption[] = [];
    const seenVariant = new Set<string>();
    for (const v of Array.isArray(m.variants) ? m.variants : []) {
      if (!v || typeof v.id !== "string" || !v.id || seenVariant.has(v.id)) continue;
      seenVariant.add(v.id);
      variants.push({ id: v.id, label: variantLabel(v.id, defaultLabel) });
    }
    const dv = m.experimental?.defaultVariant;
    const defaultVariant = dv && seenVariant.has(dv) ? dv : "";
    out.push({
      key,
      providerID: m.providerID,
      modelID,
      name,
      providerName,
      label: `${name} — ${providerName}`,
      variants,
      defaultVariant,
    });
  }
  out.sort((a, b) => `${a.name} ${a.providerName}`.localeCompare(`${b.name} ${b.providerName}`));
  return out;
}

// ------------------------------- plugin ------------------------------------

export default plugin.defineWindow((ctx) => {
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
  const prefsStore = Store.Value<Prefs>("prefs", DEFAULT_PREFS);
  const changed = ctx.CreateSignal();
  const titleEditor = ctx.CreateEditor("");
  const promptEditor = ctx.CreateEditor("");
  const searchEditor = ctx.CreateEditor("");
  const projectSearchEditor = ctx.CreateEditor("");
  const serverSearchEditor = ctx.CreateEditor("");
  const modelSearchEditor = ctx.CreateEditor("");

  // ------------------------------ state ------------------------------------

  const catalog = {
    servers: [] as ServerItem[],
    serversSig: "",
    projects: [] as ProjectItem[],
    projectsByServer: {} as Record<string, ProjectsState>,
    /** Project của task cũ không còn trong danh sách server (chỉ dùng để hiển thị/sửa task). */
    orphans: {} as Record<string, ProjectItem>,
    modelsByKey: {} as Record<string, ModelsState>,
  };
  const modelsPromises: Record<string, Promise<ModelsState> | undefined> = {};
  let catalogVersion = 0;

  const form = {
    mode: "new" as FormMode,
    taskID: "",
    /** Khoá project đã chọn (server + id). */
    projectKey: "",
    modelKey: "",
    /** Effort/variant đã chọn cho model; rỗng = mặc định. */
    variant: "",
    saving: false,
    error: "",
    attempt: 0,
  };
  let formVersion = 0;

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
  let homeCollapsed = false;
  let homeDirectory = "";
  let homeServer = "";
  let boardDirectory = "";
  let modal: ModalId = "";
  /** Dialog Kanban (host Dialog) đang mở trong cửa sổ này. */
  let boardOpen = false;
  let titlebar: Contribution | null = null;
  /** Đang chờ người dùng chọn thư mục trong hộp thoại "Open project" gốc của OpenCode. */
  let pendingPick: PendingProjectPick | null = null;
  let queueBusy = false;
  let reconcileTimer: TaskHandle | null = null;
  let reconciling = false;
  let reconcileAgain = false;
  const starting = new Set<string>();

  function bumpCatalog() {
    catalogVersion++;
    changed.Fire();
  }

  function bumpForm() {
    formVersion++;
    changed.Fire();
  }

  function bump() {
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
    const raw = prefsStore.Get();
    if (!raw || typeof raw !== "object") {
      return { lastProjectID: "", lastProjectServer: LOCAL_SERVER, lastModelByProject: {}, lastVariantByModel: {} };
    }
    return {
      lastProjectID: typeof raw.lastProjectID === "string" ? raw.lastProjectID : "",
      lastProjectServer:
        typeof raw.lastProjectServer === "string" && raw.lastProjectServer ? raw.lastProjectServer : LOCAL_SERVER,
      lastModelByProject:
        raw.lastModelByProject && typeof raw.lastModelByProject === "object" ? raw.lastModelByProject : {},
      lastVariantByModel:
        raw.lastVariantByModel && typeof raw.lastVariantByModel === "object" ? raw.lastVariantByModel : {},
    };
  }

  function savePrefs(project: ProjectItem, modelKey: string, variant: string) {
    const current = getPrefs();
    prefsStore.Set({
      lastProjectID: project.id,
      lastProjectServer: project.server,
      lastModelByProject: { ...current.lastModelByProject, [project.key]: modelKey },
      lastVariantByModel: { ...current.lastVariantByModel, [modelKey]: variant || "" },
    });
  }

  function anyDoing(): boolean {
    return getTasks().some((t) => t.status === "doing");
  }

  // ----------------------------- toast -------------------------------------

  /** Thông báo ngắn bằng Toast của host (thay banner tự vẽ). */
  function notify(kind: NoticeKind, title: string, description = "") {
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
      console.warn("[kanban] không hiển thị được toast", err);
    }
  }

  /** Badge trên dock/taskbar theo số task đang chạy + đang chờ (App.SetBadge của host). */
  function syncBadge() {
    try {
      const count = getTasks().filter((t) => t.status === "doing" || t.status === "queued").length;
      App.SetBadge(count > 0 ? count : 0);
    } catch (err) {
      console.warn("[kanban] không đặt được badge", err);
    }
  }

  // ----------------------------- board dialog ------------------------------

  function refreshTitlebar() {
    try {
      titlebar?.Refresh();
    } catch {
      // bỏ qua
    }
  }

  function resetBoardUi() {
    modal = "";
    pendingDelete = "";
    if (screen !== "board") {
      screen = "board";
      form.attempt++;
    }
  }

  function openBoard() {
    clearPendingPick();
    if (!(boardOpen && Dialog.IsOpen("board"))) {
      modal = "";
      pendingDelete = "";
    }
    boardOpen = true;
    Dialog.Open("board");
    changed.Fire();
    refreshTitlebar();
  }

  function closeBoard() {
    boardOpen = false;
    resetBoardUi();
    Dialog.Close();
    changed.Fire();
    refreshTitlebar();
  }

  /** Host đóng dialog (Esc / bấm ra ngoài): đồng bộ lại state. */
  function onBoardDismissed() {
    if (!boardOpen) return;
    boardOpen = false;
    resetBoardUi();
    changed.Fire();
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

  // --------------- thêm project trên server từ xa (native OpenCode) ---------

  function clearPendingPick() {
    if (!pendingPick) return;
    if (pendingPick.timer) task.cancel(pendingPick.timer);
    pendingPick = null;
  }

  function schedulePendingPickCheck(delay: number) {
    const pending = pendingPick;
    if (!pending) return;
    if (pending.timer) task.cancel(pending.timer);
    const token = ++pending.token;
    pending.timer = task.delay(delay, () => {
      if (!pendingPick || pendingPick !== pending || pending.token !== token) return;
      pending.timer = null;
      task.spawn(checkPendingPick);
    });
  }

  function finishPendingPick(pending: PendingProjectPick, picked: ProjectItem) {
    if (pending.timer) task.cancel(pending.timer);
    pendingPick = null;
    // Mở lại Kanban (dialog cố định) và chọn project vừa thêm.
    pickerFor = pending.forWhat;
    openBoard();
    if (pending.forWhat === "filter") {
      filterProjectKey = picked.key;
      screen = "board";
      bump();
      return;
    }
    chooseProject(picked.key);
  }

  function snapshotTabs(): TabSnapshot[] {
    try {
      return (Tabs.List() ?? []).map((tab) => ({
        id: tab.id,
        kind: tab.kind === "draft" ? "draft" : "session",
        server: tab.server,
        directory: tab.directory ?? "",
        active: !!tab.active,
      }));
    } catch {
      return [];
    }
  }

  /**
   * OpenProject (host) sau khi chọn thư mục luôn tự mở một draft tab "phiên mới" + chuyển
   * server (side-effect của host, plugin không chặn được bên trong). Hàm này phát hiện draft
   * tab mới (hoặc draft tab hiện có vừa bị đổi server/thư mục), đóng ngay draft tab mới và trả
   * lại tab đang active trước đó để không lộ "phiên mới" gây khựng.
   */
  function absorbPickDraft(pending: PendingProjectPick): boolean {
    if (pending.draftId) return true;
    let tabs: TabSnapshot[];
    try {
      tabs = snapshotTabs();
    } catch {
      return false;
    }
    const before = new Map(pending.beforeTabs.map((tab) => [tab.id, tab]));
    for (const tab of tabs) {
      if (tab.kind !== "draft" || !tab.directory) continue;
      const old = before.get(tab.id);
      const isNew = !old;
      const changed = !!old && (old.server !== tab.server || old.directory !== tab.directory);
      if (!isNew && !changed) continue;
      pending.draftId = tab.id;
      pending.draftDir = tab.directory;
      if (isNew) {
        try {
          Tabs.Close(tab.id);
        } catch {
          // bỏ qua
        }
        if (pending.prevActiveTab && pending.prevActiveTab !== tab.id) {
          try {
            Tabs.Focus(pending.prevActiveTab);
          } catch {
            // bỏ qua
          }
        }
      }
      return true;
    }
    return false;
  }

  /** Có tín hiệu tab/server/route đổi: xử lý draft tab host vừa mở ngay lập tức (không chờ). */
  function handlePickSignal() {
    const pending = pendingPick;
    if (!pending || pending.draftId) return;
    if (absorbPickDraft(pending)) {
      if (pending.timer) {
        task.cancel(pending.timer);
        pending.timer = null;
      }
      const token = ++pending.token;
      task.spawn(async () => {
        if (pendingPick !== pending || pending.token !== token) return;
        await checkPendingPick();
      });
      return;
    }
    // Chưa thấy draft tab mới (tín hiệu có thể tới lệch thứ tự): thử lại ngắn.
    if (!pending.timer) schedulePendingPickCheck(0.12);
  }

  async function checkPendingPick() {
    const pending = pendingPick;
    if (!pending) return;
    if (pending.checks >= 12 || System.Now() - pending.startedAt > 120000) {
      clearPendingPick();
      return;
    }
    pending.checks++;
    absorbPickDraft(pending);
    const state = await fetchServerProjects(pending.server);
    if (pendingPick !== pending) return;
    // 1) Khớp project theo thư mục của draft tab vừa mở (đúng cả khi thư mục đã có project).
    if (pending.draftDir) {
      const byDir = state.projects.find(
        (p) => p.server === pending.server && samePickerPath(p.path, pending.draftDir),
      );
      if (byDir) {
        finishPendingPick(pending, byDir);
        return;
      }
    }
    // 2) Khớp theo project mới / vừa được cập nhật trong `/api/project`.
    if (pending.before) {
      const changedProjects = state.projects.filter(
        (p) => pending.before![p.id] === undefined || p.updatedAt > pending.before![p.id],
      );
      if (changedProjects.length) {
        changedProjects.sort(compareProjectsByUpdated);
        finishPendingPick(pending, changedProjects[0]);
        return;
      }
    }
    if (pendingPick === pending) schedulePendingPickCheck(0.1 + 0.06 * pending.checks);
  }

  /**
   * Server từ xa: dùng hộp thoại "Open project" gốc của OpenCode (`Layout.OpenProject`) —
   * đúng giao diện Add project của host — thay cho bộ chọn thư mục tự vẽ. Dialog Kanban tạm
   * đóng để hộp thoại native hiện cố định trong cửa sổ chính; khi chọn xong, project mới xuất
   * hiện trong `/api/project` và Kanban tự mở lại ở màn soạn task với project đó.
   */
  function startNativeProjectPick(serverKey: string) {
    const state = catalog.projectsByServer[serverKey];
    let before: Record<string, number> | null = null;
    if (state?.loaded) {
      before = {};
      for (const p of state.projects) before[p.id] = p.updatedAt;
    }
    const beforeTabs = snapshotTabs();
    const prevActiveTab = beforeTabs.find((tab) => tab.active)?.id ?? "";
    clearPendingPick();
    const pending: PendingProjectPick = {
      server: serverKey,
      forWhat: pickerFor,
      before,
      beforeTabs,
      prevActiveTab,
      draftDir: "",
      draftId: "",
      checks: 0,
      token: 0,
      timer: null,
      startedAt: System.Now(),
    };
    pendingPick = pending;
    closeBoard();
    try {
      Layout.OpenProject(serverKey, tr("folder.openProject"));
    } catch (err) {
      clearPendingPick();
      notify("error", tr("toast.addProject.failed"), String(err));
      return;
    }
    // Nếu danh sách project của server chưa tải xong, chụp mốc so sánh trong lúc người dùng chọn.
    if (before === null) {
      task.spawn(async () => {
        const loaded = await fetchServerProjects(serverKey);
        if (pendingPick === pending && pending.before === null) {
          const snapshot: Record<string, number> = {};
          for (const p of loaded.projects) snapshot[p.id] = p.updatedAt;
          pending.before = snapshot;
        }
      });
    }
  }

  // ----------------------------- catalog -----------------------------------

  function readServers(): ServerItem[] {
    let raw: ServerInfo[] = [];
    try {
      raw = Servers.List() ?? [];
    } catch (err) {
      console.warn("[kanban] không đọc được danh sách máy chủ", err);
    }
    const out: ServerItem[] = [];
    const seen = new Set<string>();
    const localName = tr("server.local");
    for (const s of raw) {
      if (!s || typeof s.key !== "string" || !s.key || seen.has(s.key)) continue;
      seen.add(s.key);
      let health: ServerHealth | undefined;
      try {
        health = Servers.Health(s.key) ?? undefined;
      } catch {
        health = undefined;
      }
      out.push({
        key: s.key,
        name: (s.name && s.name.trim()) || (s.key === LOCAL_SERVER ? localName : s.key),
        label: s.label ?? "",
        state: s.state ?? "ready",
        health,
        isLocal: !!s.isLocal || s.key === LOCAL_SERVER,
        current: !!s.current,
      });
    }
    if (!out.some((s) => s.isLocal)) {
      let health: ServerHealth | undefined;
      try {
        health = Servers.Health(LOCAL_SERVER) ?? undefined;
      } catch {
        health = undefined;
      }
      out.unshift({
        key: LOCAL_SERVER,
        name: localName,
        label: "",
        state: "ready",
        health,
        isLocal: true,
        current: true,
      });
    }
    out.sort((a, b) => (a.isLocal ? 0 : 1) - (b.isLocal ? 0 : 1));
    return out;
  }

  function serversSignature(list: ServerItem[]): string {
    return list
      .map((s) => {
        const h = s.health;
        const hs = h ? `${h.healthy ? 1 : 0}${h.incompatible ? "i" : ""}${h.checking ? "c" : ""}` : "-";
        return `${s.key}|${s.name}|${s.label}|${s.state}|${hs}|${s.isLocal ? 1 : 0}|${s.current ? 1 : 0}`;
      })
      .join("~");
  }

  function rebuildProjects() {
    const list: ProjectItem[] = [];
    const seen = new Set<string>();
    for (const server of catalog.servers) {
      const st = catalog.projectsByServer[server.key];
      for (const p of st ? st.projects : []) {
        if (seen.has(p.key)) continue;
        seen.add(p.key);
        list.push(p);
      }
    }
    catalog.projects = list;
  }

  /** Đọc lại danh sách server; trả về true nếu danh sách hoặc trạng thái server đổi. */
  function syncServers(): boolean {
    const prev = new Map(catalog.servers.map((s) => [s.key, s.state]));
    const next = readServers();
    const sig = serversSignature(next);
    if (sig === catalog.serversSig) return false;
    for (const s of next) {
      const st = catalog.projectsByServer[s.key];
      if (st && s.state === "ready" && prev.get(s.key) !== "ready") st.loaded = false;
    }
    catalog.servers = next;
    catalog.serversSig = sig;
    const alive = new Set(next.map((s) => s.key));
    for (const key of Object.keys(catalog.projectsByServer)) {
      if (!alive.has(key)) delete catalog.projectsByServer[key];
    }
    if (projectServerScope && !alive.has(projectServerScope)) projectServerScope = "";
    rebuildProjects();
    catalogVersion++;
    return true;
  }

  function serverByKey(key: string): ServerItem | undefined {
    return catalog.servers.find((s) => s.key === key);
  }

  function serverName(key: string): string {
    const server = serverByKey(key);
    if (server) return server.name;
    if (key === LOCAL_SERVER) return tr("server.local");
    return key.replace(/^ssh:/, "");
  }

  function findProject(key: string): ProjectItem | undefined {
    if (!key) return undefined;
    return catalog.projects.find((p) => p.key === key) ?? catalog.orphans[key];
  }

  /** Server của task; task cũ chưa lưu server thì đoán theo project trùng ID + đường dẫn, mặc định "local". */
  function taskServer(item: KanbanTask): string {
    if (item.server) return item.server;
    const match = catalog.projects.find((p) => p.id === item.projectID && samePath(p.path, item.directory));
    return match ? match.server : LOCAL_SERVER;
  }

  function anyProjectsLoading(): boolean {
    return Object.values(catalog.projectsByServer).some((s) => s.loading);
  }

  function projectErrorSummary(): string {
    for (const s of catalog.servers) {
      const st = catalog.projectsByServer[s.key];
      if (st && st.error) return st.error;
    }
    return "";
  }

  /** Sắp project theo hoạt động gần nhất do server ghi nhận (`time.active`/`time.updated`), rồi theo tên. */
  function compareProjectsByUpdated(a: ProjectItem, b: ProjectItem): number {
    const diff = (b.updatedAt || 0) - (a.updatedAt || 0);
    if (diff !== 0) return diff;
    const byName = a.name.localeCompare(b.name);
    if (byName !== 0) return byName;
    return a.key.localeCompare(b.key);
  }

  function projectFetchError(serverKey: string, detail: string): string {
    const server = serverByKey(serverKey);
    if (!server || server.isLocal) return tr("error.projects.load", { detail });
    return tr("error.projects.loadFrom", { server: server.name, detail });
  }

  async function fetchServerProjects(serverKey: string): Promise<ProjectsState> {
    const existing: ProjectsState = catalog.projectsByServer[serverKey] ?? {
      loading: false,
      loaded: false,
      error: "",
      projects: [],
    };
    const state: ProjectsState = { ...existing, loading: true, error: "" };
    catalog.projectsByServer[serverKey] = state;
    bumpCatalog();
    try {
      const res = await Server.RequestAsync<ApiProject[]>("GET", "/api/project", undefined, { server: serverKey });
      if (!res.ok || !Array.isArray(res.json)) {
        state.error = projectFetchError(serverKey, errorText(res));
      } else {
        const items: ProjectItem[] = [];
        for (const p of res.json) {
          if (!p || typeof p.id !== "string" || !p.id || typeof p.canonical !== "string" || !p.canonical) continue;
          const leaf = leafName(p.canonical);
          const name = (p.name && p.name.trim()) || leaf || p.canonical;
          items.push({
            server: serverKey,
            key: projectKeyOf(serverKey, p.id),
            id: p.id,
            name,
            path: p.canonical,
            updatedAt: p.time?.active ?? p.time?.updated ?? 0,
          });
        }
        state.projects = items;
        state.loaded = true;
        state.error = "";
      }
    } catch (err) {
      state.error = projectFetchError(serverKey, String(err));
    }
    state.loading = false;
    rebuildProjects();
    bumpCatalog();
    return state;
  }

  /**
   * Tải project của mọi server đang sẵn sàng (kể cả server SSH). force = false chỉ
   * tải server chưa có dữ liệu hoặc vừa sẵn sàng trở lại.
   */
  async function fetchProjects(force = true): Promise<ProjectItem[]> {
    syncServers();
    const ready = catalog.servers.filter((s) => s.state === "ready");
    const work: Promise<unknown>[] = [];
    for (const s of ready) {
      const existing = catalog.projectsByServer[s.key];
      if (!force && existing && existing.loaded && !existing.error) continue;
      work.push(fetchServerProjects(s.key));
    }
    if (work.length) await Promise.all(work);
    else bumpCatalog();
    rebuildProjects();
    return catalog.projects;
  }

  function loadModelsFor(project: ProjectItem, force = false): Promise<ModelsState> {
    const dir = project.path;
    const cacheKey = modelCacheKey(project.server, dir);
    const existing = catalog.modelsByKey[cacheKey];
    if (!force && existing && existing.loaded) return Promise.resolve(existing);
    if (!force && modelsPromises[cacheKey]) return modelsPromises[cacheKey] as Promise<ModelsState>;

    catalog.modelsByKey[cacheKey] = {
      loading: true,
      loaded: existing?.loaded ?? false,
      error: "",
      models: existing?.models ?? [],
      defaultKey: existing?.defaultKey ?? "",
    };
    bumpCatalog();

    const run = (async (): Promise<ModelsState> => {
      try {
        const encoded = Server.EncodeUri(dir);
        const listQuery = `/api/model?location%5Bdirectory%5D=${encoded}`;
        const defaultQuery = `/api/model/default?location%5Bdirectory%5D=${encoded}`;
        const opts = { server: project.server };
        const [listRes, defaultRes] = await Promise.all([
          Server.RequestAsync<{ data?: ApiModel[] }>("GET", listQuery, undefined, opts),
          Server.RequestAsync<{ data?: ApiModel | null }>("GET", defaultQuery, undefined, opts),
        ]);
        if (!listRes.ok) {
          const failed: ModelsState = {
            loading: false,
            loaded: false,
            error: tr("error.models.load", { detail: errorText(listRes) }),
            models: existing?.models ?? [],
            defaultKey: existing?.defaultKey ?? "",
          };
          catalog.modelsByKey[cacheKey] = failed;
          bumpCatalog();
          return failed;
        }
        let rawModels: ApiModel[] = Array.isArray(listRes.json?.data) ? listRes.json!.data! : [];
        let def: ApiModel | null = defaultRes.ok && defaultRes.json?.data ? defaultRes.json.data : null;
        if (!rawModels.length) {
          // Project thêm thủ công từ thư mục (chưa có trong registry của server): dùng danh mục model mặc định của server.
          const [fbList, fbDefault] = await Promise.all([
            Server.RequestAsync<{ data?: ApiModel[] }>("GET", "/api/model", undefined, opts),
            Server.RequestAsync<{ data?: ApiModel | null }>("GET", "/api/model/default", undefined, opts),
          ]);
          const fbModels = fbList.ok && Array.isArray(fbList.json?.data) ? fbList.json!.data! : [];
          if (fbModels.length) {
            rawModels = fbModels;
            if (fbDefault.ok && fbDefault.json?.data) def = fbDefault.json.data;
          }
        }
        const models = normalizeModels(rawModels, (providerID, modelID) => Models.Get(providerID, modelID), tr);
        let defaultKey = "";
        if (def && typeof def.providerID === "string") {
          defaultKey = modelKeyOf(def.providerID, def.modelID ?? def.id ?? "");
        }
        const state: ModelsState = {
          loading: false,
          loaded: true,
          error: models.length ? "" : tr("error.models.none"),
          models,
          defaultKey,
        };
        catalog.modelsByKey[cacheKey] = state;
        bumpCatalog();
        return state;
      } catch (err) {
        const failed: ModelsState = {
          loading: false,
          loaded: false,
          error: tr("error.models.load", { detail: String(err) }),
          models: existing?.models ?? [],
          defaultKey: existing?.defaultKey ?? "",
        };
        catalog.modelsByKey[cacheKey] = failed;
        bumpCatalog();
        return failed;
      }
    })();

    modelsPromises[cacheKey] = run;
    void run.finally(() => {
      if (modelsPromises[cacheKey] === run) delete modelsPromises[cacheKey];
    });
    return run;
  }

  function pickModelKey(project: ProjectItem, state: ModelsState, preferredKey: string): string {
    const has = (key: string) => !!key && state.models.some((m) => m.key === key);
    if (has(preferredKey)) return preferredKey;
    const prefs = getPrefs();
    const saved = prefs.lastModelByProject[project.key] ?? "";
    const legacy = project.server === LOCAL_SERVER ? prefs.lastModelByProject[project.id] ?? "" : "";
    const last = saved || legacy;
    if (has(last)) return last;
    if (has(state.defaultKey)) return state.defaultKey;
    return state.models[0]?.key ?? "";
  }

  function findModel(project: ProjectItem, modelKey: string): ModelOption | undefined {
    const state = catalog.modelsByKey[modelCacheKey(project.server, project.path)];
    return state?.models.find((m) => m.key === modelKey);
  }

  /**
   * Chọn effort cho model: ưu tiên giá trị truyền vào (nếu hợp lệ), rồi tới
   * lựa chọn lần trước đã lưu, rồi tới defaultVariant của model, cuối cùng là mặc định.
   * preferred === undefined nghĩa là không có gì để ưu tiên trước prefs.
   */
  function pickVariantFor(model: ModelOption | undefined, preferred?: string): string {
    if (!model) return "";
    const valid = (v: string) => v === "" || model.variants.some((x) => x.id === v);
    if (preferred !== undefined && valid(preferred)) return preferred;
    const prefs = getPrefs();
    if (Object.prototype.hasOwnProperty.call(prefs.lastVariantByModel, model.key)) {
      const saved = prefs.lastVariantByModel[model.key] ?? "";
      if (valid(saved)) return saved;
    }
    return model.defaultVariant || "";
  }

  /** Đặt model + effort mặc định cho form từ state model của project. */
  function applyModelSelection(
    project: ProjectItem,
    state: ModelsState,
    preferredKey: string,
    preferredVariant?: string,
  ) {
    const key = pickModelKey(project, state, preferredKey);
    form.modelKey = key;
    const model = state.models.find((m) => m.key === key);
    form.variant = pickVariantFor(model, preferredVariant);
  }

  async function refreshCatalog(showFeedback = false) {
    await fetchProjects(true);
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
          bumpForm();
        }
      }
    }
    if (showFeedback) {
      const err = projectErrorSummary();
      if (err) notify("error", tr("toast.reload.failed"), err);
      else notify("success", tr("toast.reload.done"), tr("count.projects", { count: catalog.projects.length }));
    }
  }

  // --------------------------- screen: compose -----------------------------

  function closeCompose() {
    screen = "board";
    form.attempt++;
    form.error = "";
    pendingDelete = "";
    bump();
  }

  function openComposeNew(prefer?: { server?: string; directory?: string }) {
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
    titleEditor.SetText("");
    promptEditor.SetText("");
    bump();

    task.spawn(async () => {
      const projects = await fetchProjects(true);
      if (attempt !== form.attempt || screen !== "compose") return;
      const prefs = getPrefs();
      let project = projects.find(
        (p) => p.server === prefs.lastProjectServer && p.id === prefs.lastProjectID,
      );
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
        bumpForm();
        return;
      }
      form.projectKey = project.key;
      bumpForm();
      const state = await loadModelsFor(project);
      if (attempt !== form.attempt || screen !== "compose" || form.projectKey !== project.key) return;
      if (!state.loaded) {
        form.error = state.error || tr("model.loadError");
        bumpForm();
        return;
      }
      applyModelSelection(project, state, "");
      if (!form.modelKey) form.error = state.error || tr("form.error.noModels");
      bumpForm();
    });
  }

  function openComposeEdit(taskID: string) {
    const target = getTasks().find((t) => t.id === taskID);
    if (!target || target.status === "doing") return;
    const targetServer = taskServer(target);
    const targetKey = projectKeyOf(targetServer, target.projectID);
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
    titleEditor.SetText(target.title);
    promptEditor.SetText(target.prompt);
    bump();

    task.spawn(async () => {
      await fetchProjects(true);
      if (attempt !== form.attempt || screen !== "compose") return;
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
        bumpCatalog();
      }
      const state = await loadModelsFor(project);
      if (attempt !== form.attempt || screen !== "compose") return;
      if (!state.loaded) {
        form.error = state.error || tr("model.loadError");
        bumpForm();
        return;
      }
      applyModelSelection(project, state, target.model.key, target.model.variant ?? undefined);
      bumpForm();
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
      bumpForm();
      return;
    }
    if (!project) {
      form.error = tr("form.error.projectRequired");
      bumpForm();
      return;
    }
    if (!model) {
      form.error = tr("form.error.modelRequired");
      bumpForm();
      return;
    }

    form.saving = true;
    form.error = "";
    bumpForm();

    // Effort: nếu giá trị đang chọn không còn hợp lệ với model thì quay về mặc định.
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
          model: stripModel(model, variant),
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
          model: stripModel(model, variant),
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
      bumpForm();
    } finally {
      form.saving = false;
      bumpForm();
    }
  }

  // --------------------- modal overlay trong dialog Kanban ------------------
  // Các bộ chọn project / máy chủ / model là overlay nằm gọn trong dialog Kanban
  // (cùng cửa sổ, cố định theo dialog). Thêm project trên server từ xa dùng hộp thoại
  // "Open project" gốc của OpenCode (`Layout.OpenProject`), không tự vẽ bộ chọn thư mục.

  function closeModal() {
    modal = "";
    bump();
  }

  function openProjectPicker(forWhat: PickerFor) {
    clearPendingPick();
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
    clearPendingPick();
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
    // Thêm project:
    // - Máy này: hộp thoại thư mục gốc của hệ điều hành qua OpenCode (`Workspace.PickDirectoryAsync`).
    // - Server khác (SSH, WSL, loopback khác): hộp thoại "Open project" gốc của OpenCode
    //   (`Layout.OpenProject`) — đúng giao diện Add project của host (path + chip + cây thư mục).
    if (server.isLocal) {
      task.spawn(() => pickLocalProject(serverKey));
      return;
    }
    startNativeProjectPick(serverKey);
  }

  function addProjectError(detail: string) {
    if (pickerFor === "filter") {
      notify("error", tr("toast.addProject.failed"), detail);
      return;
    }
    form.error = tr("folder.addError", { detail });
    bumpForm();
  }

  /**
   * Đăng ký thư mục local thành project thật trên server rồi chọn nó.
   * Dùng đúng cách OpenCode "Add project": GET /api/location?location[directory]=… rồi đọc lại
   * GET /api/project — không tự bịa id project lưu riêng trong plugin.
   */
  async function addProjectFromDirectory(serverKey: string, rawDir: string): Promise<boolean> {
    const server = serverByKey(serverKey);
    const path = canonicalPickerPath((rawDir || "").trim());
    if (!server || !path) return false;
    const existing = catalog.projects.find((p) => p.server === serverKey && samePickerPath(p.path, path));
    if (existing) {
      chooseProject(existing.key);
      return true;
    }
    let res: ServerResponse<ApiLocation>;
    try {
      res = await Server.RequestAsync<ApiLocation>(
        "GET",
        `/api/location?location%5Bdirectory%5D=${Server.EncodeUri(path)}`,
        undefined,
        { server: serverKey },
      );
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
    const dir = canonicalPickerPath(info.location || info.project?.canonical || info.project?.directory || path) || path;
    if (!id) {
      addProjectError(tr("folder.noProjectForDir"));
      return false;
    }
    // Đọc lại danh sách project thật của server để có tên/canonical chuẩn.
    await fetchServerProjects(serverKey);
    let item = catalog.projects.find(
      (p) => p.server === serverKey && (p.id === id || samePickerPath(p.path, dir)),
    );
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
      bumpCatalog();
    }
    chooseProject(item.key);
    return true;
  }

  /** Máy này: mở hộp thoại thư mục gốc của hệ điều hành qua OpenCode rồi đăng ký project. */
  async function pickLocalProject(serverKey: string) {
    const server = serverByKey(serverKey);
    if (!server) return;
    // Đóng modal trước khi mở hộp thoại hệ điều hành (OpenCode cũng đóng menu/dialog trước).
    modal = "";
    bump();
    let picked: string | null = null;
    try {
      picked = await Workspace.PickDirectoryAsync({ title: tr("folder.openProject") });
    } catch (err) {
      addProjectError(String(err));
      return;
    }
    if (!picked) return;
    await addProjectFromDirectory(serverKey, picked);
  }

  function chooseProject(key: string) {
    if (pickerFor === "filter") {
      filterProjectKey = key;
      screen = "board";
      pendingDelete = "";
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
      if (attempt !== form.attempt || screen !== "compose" || form.projectKey !== project.key) return;
      if (!state.loaded) {
        form.error = state.error || tr("model.loadError");
        bumpForm();
        return;
      }
      applyModelSelection(project, state, "");
      if (!form.modelKey) form.error = state.error || tr("form.error.noModels");
      bumpForm();
    });
  }

  function openModelPicker() {
    const project = findProject(form.projectKey);
    if (!project) {
      form.error = tr("form.error.projectFirst");
      bumpForm();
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
      if (form.projectKey !== project.key) return;
      if (!state.loaded) {
        form.error = state.error || tr("model.loadError");
        bumpForm();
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

  // --------------------------- task actions --------------------------------

  /** Có task khác đang chạy (hoặc chuẩn bị chạy) trên cùng server, trong cùng / thư mục lồng nhau không. */
  function hasBusyConflict(taskID: string, serverKey: string, directory: string): boolean {
    for (const t of getTasks()) {
      if (t.id === taskID) continue;
      if (
        (t.status === "doing" || starting.has(t.id)) &&
        taskServer(t) === serverKey &&
        pathsOverlap(t.directory, directory)
      ) {
        return true;
      }
    }
    return false;
  }

  function queueTask(target: KanbanTask) {
    if (target.status === "queued") return;
    const now = System.Now();
    updateTask(target.id, (t) =>
      t.status === "doing" || t.status === "queued"
        ? t
        : { ...t, status: "queued", queuedAt: now, error: undefined, finishedAt: undefined, updatedAt: now },
    );
    notify("info", tr("toast.task.queued"), target.title);
  }

  /** Khởi động task đầu tiên trong hàng chờ của mỗi project đang rảnh. */
  function processQueues() {
    if (queueBusy) return;
    queueBusy = true;
    try {
      const queued = getTasks()
        .filter((t) => t.status === "queued")
        .sort((a, b) => (a.queuedAt ?? a.updatedAt ?? 0) - (b.queuedAt ?? b.updatedAt ?? 0));
      const planned: Array<{ server: string; dir: string }> = [];
      for (const item of queued) {
        const serverKey = taskServer(item);
        const server = serverByKey(serverKey);
        if (!server || server.state !== "ready") continue;
        if (hasBusyConflict(item.id, serverKey, item.directory)) continue;
        if (planned.some((p) => p.server === serverKey && pathsOverlap(p.dir, item.directory))) continue;
        planned.push({ server: serverKey, dir: item.directory });
        task.spawn(() => startTask(item.id));
      }
    } finally {
      queueBusy = false;
    }
  }

  function cancelQueue(taskID: string) {
    const target = getTasks().find((t) => t.id === taskID);
    if (!target || target.status !== "queued") return;
    const now = System.Now();
    updateTask(taskID, (t) =>
      t.status === "queued" ? { ...t, status: "todo", queuedAt: undefined, updatedAt: now } : t,
    );
    notify("info", tr("toast.task.queueCancelled"), target.title);
  }

  async function startTask(taskID: string) {
    if (starting.has(taskID)) return;
    const target = getTasks().find((t) => t.id === taskID);
    if (!target || target.status === "doing") return;
    const serverKey = taskServer(target);

    // Mỗi project (kể cả thư mục lồng nhau) chỉ chạy một session tại một thời điểm, xét theo từng server.
    if (hasBusyConflict(taskID, serverKey, target.directory)) {
      if (target.status !== "queued") queueTask(target);
      return;
    }

    const wasQueued = target.status === "queued";
    const revertQueued = () => {
      if (!wasQueued) return;
      const now = System.Now();
      updateTask(taskID, (t) =>
        t.status === "queued" ? { ...t, status: "todo", queuedAt: undefined, updatedAt: now } : t,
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
      // Giữ nguyên trạng thái chờ để tự chạy lại khi server kết nối lại.
      const reason = serverStateLabel(server.state, server.health, tr) || tr("server.notReady");
      notify("error", tr("toast.task.startFailed"), tr("task.error.serverNotReady", { server: server.name, reason }));
      return;
    }
    // CanWrite() phản ánh server hiện tại của cửa sổ; với server khác, để request tự báo lỗi nếu thiếu quyền.
    const currentServer = Servers.Current() || LOCAL_SERVER;
    if (serverKey === currentServer && !Server.CanWrite()) {
      notify("error", tr("toast.task.startFailed"), tr("task.error.serverWritePermission"));
      revertQueued();
      return;
    }

    const opts = { server: serverKey };
    starting.add(taskID);
    try {
      const title = (target.title || deriveTitle(target.prompt, tr("task.untitled"))).slice(0, 120);
      const modelRef: { id: string; providerID: string; variant?: string } = {
        id: target.model.modelID,
        providerID: target.model.providerID,
      };
      if (target.model.variant) modelRef.variant = target.model.variant;
      const created = await Server.RequestAsync<{ data?: { id?: string } }>(
        "POST",
        "/api/session",
        {
          title,
          model: modelRef,
          location: { directory: target.directory },
        },
        opts,
      );
      const sessionID = created.ok && created.json?.data?.id ? created.json.data.id : "";
      if (!sessionID) {
        notify("error", tr("toast.session.createFailed"), errorText(created));
        revertQueued();
        return;
      }

      // Task có thể đã bị xoá trong lúc chờ tạo session: dừng session vừa tạo.
      if (!getTasks().some((t) => t.id === taskID)) {
        try {
          await Server.RequestAsync(
            "POST",
            `/api/session/${Server.EncodeUri(sessionID)}/interrupt`,
            undefined,
            opts,
          );
        } catch {
          // bỏ qua
        }
        return;
      }

      const now = System.Now();
      updateTask(taskID, (t) => ({
        ...t,
        status: "doing",
        server: serverKey,
        sessionID,
        startedAt: now,
        finishedAt: undefined,
        queuedAt: undefined,
        error: undefined,
        seenRunning: false,
        lastActiveAt: undefined,
        updatedAt: now,
      }));

      try {
        Sessions.SetOwner(sessionID, { badge: "Kanban", hideFromList: false });
      } catch (err) {
        console.warn("[kanban] không đặt được nhãn session", err);
      }

      let sent: ServerResponse<any>;
      try {
        sent = await Server.RequestAsync(
          "POST",
          `/api/session/${Server.EncodeUri(sessionID)}/prompt`,
          {
            text: target.prompt,
            delivery: "queue",
          },
          opts,
        );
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
                updatedAt: failedAt,
              }
            : t,
        );
        notify("error", tr("toast.prompt.sendFailed"), reason);
        return;
      }

      requestReconcile(1.0);
    } catch (err) {
      notify("error", tr("toast.task.startFailed"), String(err));
      revertQueued();
    } finally {
      starting.delete(taskID);
      // Nếu task vừa rồi thất bại trước khi kịp chạy, hàng chờ của project có thể tiến tiếp.
      processQueues();
    }
  }

  async function stopTask(taskID: string) {
    const target = getTasks().find((t) => t.id === taskID);
    if (!target || target.status !== "doing" || !target.sessionID) return;
    try {
      const res = await Server.RequestAsync(
        "POST",
        `/api/session/${Server.EncodeUri(target.sessionID)}/interrupt`,
        undefined,
        { server: taskServer(target) },
      );
      if (!res.ok) {
        notify("error", tr("toast.session.stopFailed"), errorText(res));
        return;
      }
      notify("info", tr("toast.task.stopRequested"), target.title);
      requestReconcile(0.8);
    } catch (err) {
      notify("error", tr("toast.session.stopFailed"), String(err));
    }
  }

  function askDelete(taskID: string) {
    pendingDelete = pendingDelete === taskID ? "" : taskID;
    bump();
    return undefined;
  }

  async function deleteTask(taskID: string) {
    const target = getTasks().find((t) => t.id === taskID);
    if (!target) return;
    pendingDelete = "";
    // Task đang chạy: dừng session trước để không chiếm "khoá" project của hàng chờ.
    if (target.status === "doing" && target.sessionID) {
      try {
        await Server.RequestAsync(
          "POST",
          `/api/session/${Server.EncodeUri(target.sessionID)}/interrupt`,
          undefined,
          { server: taskServer(target) },
        );
      } catch (err) {
        console.warn("[kanban] không dừng được session khi xoá task", err);
      }
    }
    setTasks(getTasks().filter((t) => t.id !== taskID));
    notify("info", tr("toast.task.deleted"), target.title);
    processQueues();
  }

  function openSession(target: KanbanTask) {
    if (!target.sessionID) return;
    const tab = Tabs.Open({ server: taskServer(target), sessionId: target.sessionID, focus: true });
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
    const now = System.Now();
    if (lane === "queued") {
      if (target.status === "queued") return;
      updateTask(target.id, (t) =>
        t.status === "queued" || t.status === "doing"
          ? t
          : { ...t, status: "queued", queuedAt: now, error: undefined, finishedAt: undefined, updatedAt: now },
      );
      return;
    }
    if (lane === "todo") {
      if (target.status === "todo") return;
      updateTask(target.id, (t) =>
        t.status === "todo"
          ? t
          : { ...t, status: "todo", queuedAt: undefined, error: undefined, finishedAt: undefined, updatedAt: now },
      );
      return;
    }
    // lane === "done"
    if (target.status === "done" || target.status === "queued") return;
    updateTask(target.id, (t) =>
      t.status === "done"
        ? t
        : { ...t, status: "done", queuedAt: undefined, error: undefined, finishedAt: now, updatedAt: now },
    );
  }

  // ----------------------------- reconciler --------------------------------

  function requestReconcile(delaySeconds = 1.5) {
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
          ? { ...t, status, queuedAt: undefined, error: undefined, finishedAt: undefined, updatedAt: now }
          : { ...t, status, queuedAt: undefined, error, finishedAt: now, updatedAt: now };
      return finished;
    });
    if (!finished) return;
    tasksStore.Set(next);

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
      console.warn("[kanban] không gửi được thông báo", err);
    }
  }

  /** Session đang chạy theo Sessions service của host (busy hoặc đang chờ người dùng). */
  function sessionIsRunning(session: Session): boolean {
    return !!(
      session.busy ||
      session.status === "busy" ||
      session.status === "waiting-permission" ||
      session.status === "waiting-question"
    );
  }

  async function reconcile() {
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

        // Trạng thái sống lấy từ Sessions service của host (Sessions.Get + Sessions.Changed),
        // không tự poll /api/session/active nữa.
        const session = Sessions.Get(sid, serverKey) ?? null;
        const cur = getTasks().find((x) => x.id === item.id);
        if (!cur || cur.status !== "doing" || cur.sessionID !== sid) continue;

        if (session && sessionIsRunning(session)) {
          if (!cur.seenRunning) {
            updateTask(item.id, (x) =>
              x.status === "doing" && x.sessionID === sid ? { ...x, seenRunning: true, lastActiveAt: now } : x,
            );
          }
          continue;
        }

        // Session đã dừng (hoặc host chưa thấy): đọc outcome cuối từ server một lần.
        let infoRes: ServerResponse<{ data?: ApiSession }> | null = null;
        try {
          infoRes = await Server.RequestAsync<{ data?: ApiSession }>(
            "GET",
            `/api/session/${Server.EncodeUri(sid)}`,
            undefined,
            { server: serverKey },
          );
        } catch (err) {
          console.warn("[kanban] không đọc được session", err);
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
              if (now - (latest.startedAt ?? latest.updatedAt ?? now) < 15000) continue;
              finishTask(item.id, sid, "failed", tr("task.error.sessionNotStarted"));
              continue;
            }
            finishTask(item.id, sid, "done");
            continue;
          }
        }

        // Không đọc được REST: dùng trạng thái Session của host nếu đã có.
        const latestSession = Sessions.Get(sid, serverKey) ?? session;
        if (!latestSession) continue;
        if (latestSession.status === "error" || latestSession.lastErrorStatus) {
          finishTask(item.id, sid, "failed", tr("task.error.agentFailed"));
          continue;
        }
        const hasRun = !!latest.seenRunning || !!latestSession.updated || (latestSession.messages ?? 0) > 0;
        if (!hasRun) {
          if (now - (latest.startedAt ?? latest.updatedAt ?? now) < 15000) continue;
          finishTask(item.id, sid, "failed", tr("task.error.sessionNotStarted"));
          continue;
        }
        finishTask(item.id, sid, "done");
      }
    } catch (err) {
      console.warn("[kanban] reconcile lỗi", err);
    } finally {
      reconciling = false;
      const again = reconcileAgain;
      reconcileAgain = false;
      // Lưới an toàn thưa hơn: Sessions.Changed đã đánh thức reconcile ngay khi session đổi.
      if (anyDoing()) requestReconcile(again ? 0.4 : 5);
    }
  }

  // ------------------------------- UI --------------------------------------
  // Bám sát ngôn ngữ thiết kế của OpenCode Desktop (xem packages/desktop/plugins/*):
  // - chữ: body 13/20 tracking -0.04, heading 13 medium, tiêu đề 15 medium tracking -0.13, ghi chú 12/16
  // - panel: radius 8, viền 0.5px border-base trên nền bg-base; khối/cột dùng surface-1
  // - thẻ: bg-base, viền border-weak 0.5, radius 6; hàng chọn: hover surface-hover, radius 6
  // - nút: contrast (chính), neutral (phụ), ghost / ghost-muted (hàng, icon)

  const T_TITLE: UiTextProps = { size: 15, weight: "medium", lineHeight: 20, tracking: -0.13 };
  const T_HEADING: UiTextProps = { size: 13, weight: "medium", lineHeight: 16, tracking: -0.04 };
  const T_BODY: UiTextProps = { size: 13, weight: "regular", lineHeight: 20, tracking: -0.04 };
  const T_LINE: UiTextProps = { size: 13, weight: "regular", lineHeight: 16, tracking: -0.04 };
  const T_LINE_MED: UiTextProps = { size: 13, weight: "medium", lineHeight: 16, tracking: -0.04 };
  const T_NOTE: UiTextProps = { size: 12, weight: "regular", lineHeight: 16 };
  const T_NOTE_MED: UiTextProps = { size: 12, weight: "medium", lineHeight: 16 };
  const T_CARD_TITLE: UiTextProps = { size: 13, weight: "medium", lineHeight: 18, tracking: -0.04 };
  const T_CARD_BODY: UiTextProps = { size: 13, weight: "regular", lineHeight: 18, tracking: -0.04 };
  const HOME_ROW_LIMIT = 5;

  function hairline(key: string, fill: SemanticToken = "border-base"): UiNode {
    return ui.divider({ key, w: "full", color: fill, shrink: false });
  }

  function statusDot(fill: Color, size = 6): UiNode {
    return ui.box({ key: "dot", w: size, h: size, radius: size / 2, fill, shrink: false });
  }

  const AVATAR_FILLS: SemanticToken[] = [
    "avatar-orange",
    "avatar-yellow",
    "avatar-cyan",
    "avatar-green",
    "avatar-red",
    "avatar-pink",
    "avatar-blue",
    "avatar-purple",
  ];

  /** Letter tile theo token avatar của OpenCode: màu nền hash từ tên, chữ `avatar-text`, viền `avatar-ring`. */
  function letterTile(seed: string, size: number): UiNode {
    let hash = 0;
    for (const ch of seed || "") hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
    const fill = AVATAR_FILLS[hash % AVATAR_FILLS.length];
    return ui.col(
      {
        key: "tile",
        w: size,
        h: size,
        radius: 6,
        fill,
        border: "avatar-ring",
        borderWidth: 0.5,
        center: true,
        shrink: false,
      },
      [
        ui.text(initialOf(seed), {
          key: "l",
          size: size >= 28 ? 12 : 11,
          weight: "medium",
          lineHeight: size - 8,
          color: "avatar-text",
        }),
      ],
    );
  }

  function glyphTile(icon: IconName, size: number): UiNode {
    return ui.col(
      {
        key: "tile",
        w: size,
        h: size,
        radius: 6,
        fill: "surface-2",
        border: "border-weak",
        borderWidth: 0.5,
        center: true,
        shrink: false,
      },
      [ui.icon(icon, { key: "ic", size: 14, color: "icon-weak" })],
    );
  }

  function taskModelBadge(item: KanbanTask): string {
    const variant = item.model.variant;
    if (!variant) return item.model.name;
    return `${item.model.name} · ${item.model.variantName || variantLabel(variant)}`;
  }

  function taskProjectText(item: KanbanTask): string {
    const serverKey = taskServer(item);
    if (serverKey === LOCAL_SERVER) return item.projectName;
    return `${item.projectName} · ${serverName(serverKey)}`;
  }

  function taskMetaText(item: KanbanTask): string {
    return `${taskProjectText(item)} · ${taskModelBadge(item)}`;
  }

  function liveInfo(item: KanbanTask, session: Session | null): { label: string; tone: SemanticToken } {
    if (item.status === "doing") {
      let label = tr("status.running");
      let tone: SemanticToken = "text-muted";
      if (session) {
        if (session.status === "waiting-permission") {
          label = tr("status.waitingPermission");
          tone = "status-warning";
        } else if (session.status === "waiting-question") {
          label = tr("status.waitingQuestion");
          tone = "status-warning";
        } else if (session.status === "error" || session.lastErrorStatus) {
          label = tr("status.error");
          tone = "status-danger";
        } else if (!session.busy && session.status === "idle") {
          label = tr("status.finishing");
        }
      }
      return { label, tone };
    }
    if (item.status === "queued") return { label: tr("status.queued"), tone: "text-muted" };
    if (item.status === "done") return { label: tr("status.done"), tone: "text-faint" };
    if (item.status === "failed") return { label: tr("status.failed"), tone: "status-danger" };
    return { label: tr("status.todo"), tone: "text-faint" };
  }

  // ------------------------------ Home -------------------------------------

  function homeTaskOrder(tasks: KanbanTask[]): KanbanTask[] {
    const rank: Record<TaskStatus, number> = { doing: 0, queued: 1, todo: 2, failed: 3, done: 4 };
    return tasks.slice().sort((a, b) => {
      const r = rank[a.status] - rank[b.status];
      if (r !== 0) return r;
      if (a.status === "doing") return (a.startedAt ?? 0) - (b.startedAt ?? 0);
      if (a.status === "queued") return (a.queuedAt ?? a.updatedAt ?? 0) - (b.queuedAt ?? b.updatedAt ?? 0);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }

  function buildHomeHeader(view: View, opts: RenderOpts, summary: string, running: number, queued: number): UiNode {
    const collapsed = homeCollapsed;
    return ui.row({ key: "home-head", w: "full", h: 28, pl: 6, pr: 2, align: "center", gap: 6 }, [
      ui.text("Kanban", { key: "title", ...T_HEADING, color: "text-muted", noWrap: true }),
      ui.text(summary, { key: "summary", ...T_NOTE, color: "text-faint", noWrap: true }),
      running > 0
        ? ui.row({ key: "run", gap: 5, align: "center", shrink: false }, [
            ui.loader({ key: "spin", size: 11 }),
            ui.text(tr("title.running", { count: running }), { key: "t", ...T_NOTE, color: "text-muted", noWrap: true }),
          ])
        : null,
      queued > 0
        ? ui.text(tr("title.queued", { count: queued }), { key: "queued", ...T_NOTE, color: "text-faint", noWrap: true })
        : null,
      ui.spacer({ key: "sp" }),
      ui.iconButton({
        key: "collapse",
        icon: collapsed ? "chevron-right" : "chevron-down",
        size: "small",
        variant: "ghost-muted",
        help: collapsed ? tr("home.expand") : tr("home.collapse"),
        onPress: view.Handler(() => {
          homeCollapsed = !homeCollapsed;
          bump();
        }),
      }),
      ui.iconButton({
        key: "refresh",
        icon: "refresh",
        size: "small",
        variant: "ghost-muted",
        help: tr("action.reload"),
        onPress: view.Handler(() => task.spawn(() => refreshCatalog(true))),
      }),
      ui.button({
        key: "new",
        text: tr("action.newTask"),
        icon: "plus",
        size: "small",
        variant: "neutral",
        onPress: view.Handler(() => composeNewFrom("home", opts.directory, opts.server)),
      }),
    ]);
  }

  function buildHomeRow(view: View, item: KanbanTask, session: Session | null): UiNode {
    const meta = taskMetaText(item);
    const hasSession = !!item.sessionID;
    const onPress = hasSession ? () => openSession(item) : () => composeEditFrom("home", item.id);
    const info = liveInfo(item, session);
    let label = info.label;
    if (item.status === "done" && item.finishedAt) label = tr("task.doneAt", { time: I18n.Date(item.finishedAt, "time") });

    const glyph =
      item.status === "doing"
        ? ui.loader({ key: "spin", size: 12 })
        : statusDot(
            item.status === "queued"
              ? "status-info"
              : item.status === "done"
                ? "status-success"
                : item.status === "failed"
                  ? "status-danger"
                  : "icon-weaker",
            6,
          );

    const actions: (UiNode | null)[] = [];
    if (item.status === "todo" || (item.status === "done" && !item.sessionID)) {
      actions.push(
        ui.iconButton({
          key: "run",
          icon: "arrow-right",
          size: "small",
          variant: "ghost-muted",
          help: tr("action.runTask"),
          onPress: view.Handler(() => task.spawn(() => startTask(item.id))),
        }),
      );
    } else if (item.status === "queued") {
      actions.push(
        ui.iconButton({
          key: "cancel-queue",
          icon: "xmark-small",
          size: "small",
          variant: "ghost-muted",
          help: tr("action.cancelQueue"),
          onPress: view.Handler(() => cancelQueue(item.id)),
        }),
      );
    } else if (item.status === "doing") {
      actions.push(
        ui.iconButton({
          key: "stop",
          icon: "stop",
          size: "small",
          variant: "ghost-muted",
          help: tr("action.stopTask"),
          onPress: view.Handler(() => task.spawn(() => stopTask(item.id))),
        }),
      );
    } else if (item.status === "failed") {
      actions.push(
        ui.iconButton({
          key: "run",
          icon: "refresh",
          size: "small",
          variant: "ghost-muted",
          help: tr("action.runAgain"),
          onPress: view.Handler(() => task.spawn(() => startTask(item.id))),
        }),
      );
    } else if (item.status === "done" && item.sessionID) {
      actions.push(
        ui.iconButton({
          key: "retry",
          icon: "refresh",
          size: "small",
          variant: "ghost-muted",
          help: tr("action.runAgain"),
          onPress: view.Handler(() => task.spawn(() => startTask(item.id))),
        }),
      );
    }

    return ui.row(
      {
        key: `home-task-${item.id}`,
        w: "full",
        minH: 46,
        px: 8,
        py: 3,
        gap: 4,
        align: "center",
        hover: "surface-hover",
        hoverTransition: "instant",
      },
      [
        ui.row(
          {
            key: "main",
            grow: 1,
            shrink: true,
            minW: 0,
            gap: 10,
            align: "center",
            px: 4,
            py: 5,
            role: "button",
            label: item.title,
            help: hasSession ? tr("action.openSession") : tr("action.editTask"),
            onPress: view.Handler(() => onPress()),
          },
          [
            ui.box({ key: "glyph", w: 14, h: 14, center: true, shrink: false }, [glyph]),
            ui.col({ key: "txt", grow: 1, shrink: true, minW: 0, gap: 1 }, [
              ui.text(item.title, { key: "title", ...T_LINE_MED, color: "text-strong", truncate: true }),
              ui.text(meta, { key: "meta", ...T_NOTE, color: "text-muted", truncate: true }),
            ]),
          ],
        ),
        ui.text(label, { key: "status", ...T_NOTE, color: info.tone, noWrap: true, shrink: false }),
        ...actions,
      ],
    );
  }

  function buildHomeBoard(
    view: View,
    opts: RenderOpts,
    tasks: KanbanTask[],
    live: Record<string, Session | null>,
  ): UiNode {
    const sorted = homeTaskOrder(tasks);
    const shown = sorted.slice(0, HOME_ROW_LIMIT);
    const children: (UiNode | null)[] = [];

    if (!shown.length) {
      children.push(
        ui.col({ key: "home-empty", w: "full", px: 14, py: 16, gap: 6 }, [
          ui.text(tr("home.emptyTitle"), { key: "t", ...T_HEADING, color: "text-chrome" }),
          ui.text(tr("home.emptyBody"), {
            key: "d",
            ...T_BODY,
            color: "text-muted",
            wrap: true,
          }),
        ]),
      );
    } else {
      for (let i = 0; i < shown.length; i++) {
        const item = shown[i];
        if (i > 0) children.push(hairline(`home-div-${item.id}`, "border-base"));
        children.push(buildHomeRow(view, item, live[item.id] ?? null));
      }
    }

    const rest = tasks.length - shown.length;
    children.push(hairline("home-foot-div", "border-base"));
    children.push(
      ui.row(
        {
          key: "home-foot",
          w: "full",
          h: 34,
          px: 12,
          gap: 6,
          align: "center",
          role: "button",
          label: tr("home.openBoard"),
          hover: "surface-hover",
          hoverTransition: "instant",
          onPress: view.Handler(() => openBoard()),
        },
        [
          ui.text(rest > 0 ? tr("home.openBoardMore", { count: rest }) : tr("home.openBoard"), {
            key: "t",
            ...T_NOTE_MED,
            color: "text-muted",
            grow: 1,
            shrink: true,
            minW: 0,
            truncate: true,
          }),
          ui.icon("chevron-right", { key: "chev", size: 14, color: "icon-weaker", shrink: false }),
        ],
      ),
    );

    return ui.col(
      {
        key: "home-panel",
        w: "full",
        fill: "surface-1",
        border: "border-base",
        borderWidth: 0.5,
        radius: 8,
        clip: 8,
        gap: 0,
      },
      children,
    );
  }

  // ------------------------------ dialog -----------------------------------

  function closeBoardButton(view: View): UiNode {
    return ui.iconButton({
      key: "board-close",
      icon: "xmark-small",
      size: "normal",
      variant: "ghost-muted",
      help: tr("common.close"),
      onPress: view.Handler(() => closeBoard()),
    });
  }

  function boardHeaderDescription(summary: string, running: number, queued: number): string {
    const parts = [summary];
    if (running > 0) parts.push(tr("title.running", { count: running }));
    if (queued > 0) parts.push(tr("title.queued", { count: queued }));
    return parts.join(" · ");
  }

  function buildBoardHeader(
    view: View,
    opts: RenderOpts,
    summary: string,
    running: number,
    queued: number,
    filterLabel: string,
  ): UiNode {
    return ui.col({ key: "header", w: "full", shrink: false, gap: 0 }, [
      // Header chuẩn của dialog host (title + description) + nút đóng tự quản lý state boardOpen.
      ui.row({ key: "title-row", w: "full", align: "center", gap: 4, pr: 12 }, [
        ui.dialogHeader({
          key: "board-header",
          title: tr("title.base"),
          description: boardHeaderDescription(summary, running, queued),
          hideClose: true,
          wrapTitle: false,
          grow: 1,
          minW: 0,
        }),
        closeBoardButton(view),
      ]),
      ui.row({ key: "toolbar", w: "full", align: "center", gap: 8, px: 16, pt: 2, pb: 10 }, [
        ui.field({
          key: "search",
          editor: searchEditor,
          placeholder: tr("search.tasks"),
          icon: "magnifying-glass",
          size: "normal",
          clearable: true,
          w: 200,
        }),
        ui.button({
          key: "filter",
          text: filterLabel || tr("filter.allProjects"),
          icon: "folder",
          size: "normal",
          variant: filterLabel ? "neutral" : "ghost-muted",
          help: filterLabel ? tr("filter.active", { project: filterLabel }) : tr("filter.byProject"),
          onPress: view.Handler(() => openProjectPicker("filter")),
        }),
        filterLabel
          ? ui.iconButton({
              key: "clear-filter",
              icon: "xmark-small",
              size: "small",
              variant: "ghost-muted",
              help: tr("filter.clear"),
              onPress: view.Handler(() => {
                filterProjectKey = "";
                bump();
              }),
            })
          : null,
        ui.spacer({ key: "sp" }),
        ui.iconButton({
          key: "refresh",
          icon: "refresh",
          size: "normal",
          variant: "ghost-muted",
          help: tr("action.reload"),
          onPress: view.Handler(() => task.spawn(() => refreshCatalog(true))),
        }),
        ui.button({
          key: "new",
          text: tr("action.newTask"),
          icon: "plus",
          size: "normal",
          variant: "contrast",
          onPress: view.Handler(() => composeNewFrom(opts.surface, homeDirectory || "", homeServer || undefined)),
        }),
      ]),
    ]);
  }

  function buildCard(view: View, opts: RenderOpts, item: KanbanTask, session: Session | null): UiNode {
    // Xác nhận xoá ngay trên card (Kanban tự chứa mọi thứ, không mở dialog khác của host).
    if (pendingDelete === item.id) {
      return ui.col(
        {
          key: item.id,
          w: "full",
          gap: 8,
          pad: 10,
          radius: 6,
          fill: "bg-base",
          border: "status-danger",
          borderWidth: 0.5,
        },
        [
          ui.text(tr("delete.title"), { key: "head", ...T_LINE_MED, color: "text-strong", noWrap: true }),
          ui.text(item.title, { key: "title", ...T_NOTE, color: "text-muted", maxLines: 2 }),
          ui.text(
            item.status === "doing" ? tr("delete.hintRunning") : tr("delete.hintKept"),
            { key: "hint", ...T_NOTE, color: "text-faint", wrap: true },
          ),
          ui.row({ key: "actions", w: "full", gap: 6, align: "center", justify: "end", pt: 2 }, [
            ui.button({
              key: "cancel-delete",
              text: tr("common.cancel"),
              size: "small",
              variant: "ghost",
              onPress: view.Handler(() => askDelete(item.id)),
            }),
            ui.button({
              key: "confirm-delete",
              text: tr("common.delete"),
              size: "small",
              variant: "danger",
              onPress: view.Handler(() => task.spawn(() => deleteTask(item.id))),
            }),
          ]),
        ],
      );
    }

    const metaServer =
      taskServer(item) === LOCAL_SERVER ? tr("card.localServer") : serverName(taskServer(item));
    const metaVariant = item.model.variant
      ? tr("card.metaVariant", { variant: variantLabel(item.model.variant) })
      : "";
    const metaHelp = tr("card.metaHelp", {
      server: metaServer,
      directory: item.directory,
      provider: item.model.providerName,
      model: item.model.modelID,
      variant: metaVariant,
    });
    const children: (UiNode | null)[] = [
      ui.text(item.title, {
        key: "title",
        ...T_CARD_TITLE,
        color: "text-strong",
        maxLines: 2,
      }),
      ui.text(previewText(item.prompt), {
        key: "prompt",
        ...T_CARD_BODY,
        color: "text-muted",
        maxLines: 2,
      }),
      ui.row(
        {
          key: "meta",
          w: "full",
          gap: 4,
          align: "center",
          help: metaHelp,
        },
        [
          ui.icon(taskServer(item) === LOCAL_SERVER ? "folder" : "server", {
            key: "ic",
            size: 12,
            color: "icon-weaker",
            shrink: false,
          }),
          ui.text(taskMetaText(item), {
            key: "txt",
            ...T_NOTE,
            color: "text-faint",
            grow: 1,
            shrink: true,
            minW: 0,
            truncate: true,
          }),
        ],
      ),
    ];

    if (item.status === "failed") {
      children.push(
        ui.row({ key: "error", w: "full", gap: 5, align: "start" }, [
          ui.icon("circle-exclamation", { key: "ic", size: 12, color: "status-danger", shrink: false }),
          ui.text(item.error || tr("card.taskFailed"), {
            key: "txt",
            ...T_NOTE,
            color: "status-danger",
            grow: 1,
            shrink: true,
            minW: 0,
            maxLines: 2,
          }),
        ]),
      );
    }

    const footerLeft: (UiNode | null)[] = [];
    if (item.status === "doing") {
      const info = liveInfo(item, session);
      footerLeft.push(
        ui.row({ key: "live", gap: 5, align: "center", shrink: true, minW: 0 }, [
          ui.loader({ key: "spin", size: 11 }),
          ui.text(info.label, { key: "label", ...T_NOTE, color: info.tone, truncate: true }),
        ]),
      );
    } else if (item.status === "queued") {
      footerLeft.push(
        ui.row({ key: "queued", gap: 5, align: "center", shrink: true, minW: 0 }, [
          statusDot("status-info", 5),
          ui.text(tr("card.queuedWaiting"), { key: "txt", ...T_NOTE, color: "text-muted", truncate: true }),
        ]),
      );
    } else if (item.status === "done") {
      footerLeft.push(
        ui.row({ key: "done", gap: 5, align: "center", shrink: true, minW: 0 }, [
          ui.icon("circle-check", { key: "ic", size: 12, color: "status-success", shrink: false }),
          ui.text(item.finishedAt ? tr("task.doneAt", { time: I18n.Date(item.finishedAt, "time") }) : tr("status.done"), {
            key: "txt",
            ...T_NOTE,
            color: "text-faint",
            truncate: true,
          }),
        ]),
      );
    } else if (item.status === "failed") {
      footerLeft.push(
        ui.text(tr("card.failed"), { key: "txt", ...T_NOTE, color: "status-danger", truncate: true }),
      );
    }

    const actions: (UiNode | null)[] = [];
    if (item.status === "todo" || (item.status === "done" && !item.sessionID)) {
      actions.push(
        ui.button({
          key: "run",
          text: tr("action.run"),
          icon: "arrow-right",
          size: "small",
          variant: "neutral",
          help: tr("card.runHelp"),
          onPress: view.Handler(() => task.spawn(() => startTask(item.id))),
        }),
      );
    }
    if (item.status === "queued") {
      actions.push(
        ui.iconButton({
          key: "cancel-queue",
          icon: "xmark-small",
          size: "small",
          variant: "ghost-muted",
          help: tr("card.cancelQueueHelp"),
          onPress: view.Handler(() => cancelQueue(item.id)),
        }),
      );
    }
    if (item.status === "failed" || (item.status === "done" && item.sessionID)) {
      actions.push(
        ui.iconButton({
          key: "retry",
          icon: "refresh",
          size: "small",
          variant: "ghost-muted",
          help: tr("card.retryHelp"),
          onPress: view.Handler(() => task.spawn(() => startTask(item.id))),
        }),
      );
    }
    if (item.status === "doing") {
      actions.push(
        ui.iconButton({
          key: "stop",
          icon: "stop",
          size: "small",
          variant: "ghost-muted",
          help: tr("card.stopHelp"),
          onPress: view.Handler(() => task.spawn(() => stopTask(item.id))),
        }),
      );
    }
    if (item.sessionID) {
      actions.push(
        ui.iconButton({
          key: "open",
          icon: "square-arrow-top-right",
          size: "small",
          variant: "ghost-muted",
          help: tr("action.openSession"),
          onPress: view.Handler(() => openSession(item)),
        }),
      );
    }
    if (item.status !== "doing") {
      actions.push(
        ui.iconButton({
          key: "edit",
          icon: "pencil-line",
          size: "small",
          variant: "ghost-muted",
          help: tr("action.editTask"),
          onPress: view.Handler(() => composeEditFrom(opts.surface, item.id)),
        }),
      );
    }
    actions.push(
      ui.iconButton({
        key: "del",
        icon: "trash",
        size: "small",
        variant: "ghost-muted",
        help: item.status === "doing" ? tr("card.deleteRunningHelp") : tr("card.deleteHelp"),
        onPress: view.Handler(() => askDelete(item.id)),
      }),
    );

    children.push(
      ui.row({ key: "footer", w: "full", gap: 2, align: "center" }, [
        ...footerLeft,
        ui.spacer({ key: "sp" }),
        ...actions,
      ]),
    );

    const card = ui.col(
      {
        w: "full",
        gap: 6,
        pad: 10,
        radius: 6,
        fill: "bg-base",
        border: "border-weak",
        borderWidth: 0.5,
      },
      children,
    );
    const draggable = item.status !== "doing";
    return ui.dragItem({ key: item.id, group: DRAG_GROUP, data: item.id, disabled: !draggable, w: "full" }, [
      card,
    ]);
  }

  function buildColumn(
    view: View,
    opts: RenderOpts,
    column: ColumnDef,
    list: KanbanTask[],
    live: Record<string, Session | null>,
    filtered: boolean,
  ): UiNode {
    const sorted = list.slice().sort((a, b) => {
      if (column.id === "doing") return (a.startedAt ?? 0) - (b.startedAt ?? 0);
      if (column.id === "queued") return (a.queuedAt ?? a.updatedAt ?? 0) - (b.queuedAt ?? b.updatedAt ?? 0);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    const cards: (UiNode | null)[] = [];
    if (!sorted.length) {
      const emptyText = filtered ? tr("column.filteredEmpty") : column.emptyText;
      cards.push(
        ui.col({ key: "empty", w: "full", align: "center", gap: 6, py: 18, px: 6 }, [
          ui.icon(column.emptyIcon, { key: "ic", size: 16, color: "icon-weaker" }),
          ui.text(emptyText, { key: "t", ...T_NOTE, color: "text-faint", textAlign: "center" }),
        ]),
      );
    }
    for (const item of sorted) {
      cards.push(buildCard(view, opts, item, live[item.id] ?? null));
    }

    return ui.col(
      {
        key: `col-${column.id}`,
        grow: 1,
        w: 0,
        minW: 0,
        h: "full",
        gap: 6,
        pad: 8,
        radius: 8,
        fill: "surface-1",
      },
      [
        ui.row({ key: "head", w: "full", h: 24, align: "center", gap: 6, px: 2 }, [
          statusDot(column.dot, 6),
          ui.text(column.title, { key: "title", ...T_HEADING, color: "text-chrome", noWrap: true }),
          ui.text(String(list.length), { key: "count", ...T_NOTE, color: "text-faint", tabular: true, noWrap: true }),
          ui.spacer({ key: "sp" }),
        ]),
        ui.dropZone(
          {
            key: `drop-${column.id}`,
            group: DRAG_GROUP,
            grow: 1,
            minH: 0,
            w: "full",
            onDrop: view.Handler((ev) => dropOnLane(column.id, ev.data)),
          },
          [
            ui.col(
              { key: "cards", w: "full", grow: 1, minH: 0, gap: 6, scrollY: true, pb: 2 },
              cards,
            ),
          ],
        ),
      ],
    );
  }

  function buildBoardScreen(
    view: View,
    opts: RenderOpts,
    tasks: KanbanTask[],
    live: Record<string, Session | null>,
  ): UiNode {
    const running = tasks.filter((t) => t.status === "doing").length;
    const queued = tasks.filter((t) => t.status === "queued").length;
    const filterProject = filterProjectKey ? findProject(filterProjectKey) : undefined;
    const filterTask =
      filterProjectKey && !filterProject
        ? tasks.find((t) => projectKeyOf(taskServer(t), t.projectID) === filterProjectKey)
        : undefined;
    const filterLabel = filterProject
      ? filterProject.server === LOCAL_SERVER
        ? filterProject.name
        : `${filterProject.name} · ${serverName(filterProject.server)}`
      : filterTask
        ? taskProjectText(filterTask)
        : filterProjectKey
          ? tr("filter.hiddenProject")
          : "";

    let visible = tasks;
    if (filterProjectKey) {
      visible = visible.filter((t) => projectKeyOf(taskServer(t), t.projectID) === filterProjectKey);
    }
    if (searchQuery) {
      const q = fold(searchQuery);
      visible = visible.filter((t) =>
        fold(
          `${t.title} ${t.prompt} ${t.projectName} ${serverName(taskServer(t))} ${t.model.name} ${t.model.providerName}`,
        ).includes(q),
      );
    }
    const filtered = !!searchQuery || !!filterProjectKey;

    const byLane: Record<LaneId, KanbanTask[]> = { todo: [], queued: [], doing: [], done: [] };
    for (const item of visible) {
      if (item.status === "todo") byLane.todo.push(item);
      else if (item.status === "queued") byLane.queued.push(item);
      else if (item.status === "doing") byLane.doing.push(item);
      else byLane.done.push(item);
    }
    const summary = filtered
      ? tr("count.tasksFiltered", { shown: visible.length, total: tasks.length })
      : tr("count.tasks", { count: tasks.length });
    const header = buildBoardHeader(view, opts, summary, running, queued, filterLabel);

    const lanes = ui.row(
      {
        key: "lanes",
        w: "full",
        grow: 1,
        minH: 0,
        gap: 10,
        px: 14,
        pb: 14,
        pt: 10,
        align: "stretch",
      },
      columnDefs(tr).map((column) => buildColumn(view, opts, column, byLane[column.id], live, filtered)),
    );

    return ui.col({ key: "board-screen", w: "full", h: "full", gap: 0 }, [
      header,
      hairline("header-rule"),
      lanes,
    ]);
  }

  // ------------------------------ compose ----------------------------------

  function composeOptionRow(
    view: View,
    spec: {
      key: string;
      icon: IconName;
      label: string;
      value: string;
      description: string;
      onPress: () => void;
      disabled?: boolean;
    },
  ): UiNode {
    const disabled = spec.disabled === true;
    return ui.row(
      {
        key: spec.key,
        w: "full",
        px: 12,
        py: 9,
        gap: 10,
        align: "center",
        role: "button",
        label: `${spec.label}: ${spec.value}`,
        hover: disabled ? undefined : "surface-hover",
        press: disabled ? undefined : "surface-press",
        hoverTransition: "instant",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.5 : undefined,
        onPress: disabled ? undefined : view.Handler(() => spec.onPress()),
      },
      [
        ui.icon(spec.icon, { key: "ic", size: 16, color: "icon-weak", shrink: false }),
        ui.col({ key: "txt", grow: 1, shrink: true, minW: 0, gap: 1 }, [
          ui.text(spec.label, { key: "label", ...T_NOTE, color: "text-muted", noWrap: true }),
          ui.text(spec.value, { key: "value", ...T_LINE_MED, color: "text-chrome", truncate: true }),
          ui.text(spec.description, { key: "desc", ...T_NOTE, color: "text-faint", truncate: true }),
        ]),
        ui.icon("chevron-right", { key: "chev", size: 14, color: "icon-weaker", shrink: false }),
      ],
    );
  }

  function buildComposeScreen(view: View, opts: RenderOpts): UiNode {
    const project = findProject(form.projectKey);
    const state = project ? catalog.modelsByKey[modelCacheKey(project.server, project.path)] : undefined;
    const model = state?.models.find((m) => m.key === form.modelKey);
    const editing = form.mode === "edit";

    const projectValue = project
      ? project.name
      : anyProjectsLoading() && !catalog.projects.length
        ? tr("compose.projectLoading")
        : tr("compose.projectPlaceholder");
    const projectDesc = project
      ? project.server === LOCAL_SERVER
        ? project.path
        : `${serverName(project.server)} · ${project.path}`
      : projectErrorSummary() || tr("compose.projectDesc");

    let modelValue: string;
    let modelDesc: string;
    if (!project) {
      modelValue = tr("compose.modelNoProject");
      modelDesc = tr("compose.modelNoProjectDesc");
    } else if (state?.loading && !state.loaded) {
      modelValue = tr("model.loading");
      modelDesc = tr("compose.modelLoadingDesc");
    } else if (model) {
      modelValue = model.name;
      modelDesc = `${model.providerName} · ${model.modelID}`;
    } else if (state?.error) {
      modelValue = tr("compose.modelNone");
      modelDesc = state.error;
    } else {
      modelValue = tr("model.title");
      modelDesc = tr("compose.modelSelectDesc");
    }

    const variants = model?.variants ?? [];
    const effortValue =
      form.variant === "" || !variants.some((v) => v.id === form.variant) ? DEFAULT_VARIANT_ID : form.variant;
    const effortItems: UiSegmentedItem[] = [
      { id: DEFAULT_VARIANT_ID, label: tr("variant.default") },
      ...variants.map((v) => ({ id: v.id, label: v.label })),
    ];
    const effortCurrent =
      effortValue === DEFAULT_VARIANT_ID ? tr("variant.default") : variantLabel(effortValue, tr("variant.default"));

    const header = ui.row({ key: "head", w: "full", align: "center", gap: 8, px: 14, py: 10 }, [
      ui.iconButton({
        key: "back",
        icon: "arrow-left",
        size: "normal",
        variant: "ghost-muted",
        help: tr("compose.backHelp"),
        onPress: view.Handler(() => closeCompose()),
      }),
      ui.col({ key: "titles", gap: 2, shrink: true, minW: 0 }, [
        ui.text(editing ? tr("action.editTask") : tr("compose.titleNew"), {
          key: "title",
          ...T_TITLE,
          color: "text-strong",
          noWrap: true,
        }),
        ui.text(
          editing ? tr("compose.subtitleEdit") : tr("compose.subtitleNew"),
          { key: "sub", ...T_LINE, color: "text-muted", truncate: true },
        ),
      ]),
      ui.spacer({ key: "sp" }),
      closeBoardButton(view),
    ]);

    const rows: (UiNode | null)[] = [];

    rows.push(
      ui.col({ key: "prompt-wrap", w: "full", gap: 8 }, [
        ui.row({ key: "label-row", w: "full", align: "center", gap: 8 }, [
          ui.text("Prompt", { key: "label", ...T_HEADING, color: "text-chrome", noWrap: true }),
          ui.text(tr("compose.promptHint"), {
            key: "hint",
            ...T_NOTE,
            color: "text-faint",
            grow: 1,
            shrink: true,
            minW: 0,
            truncate: true,
          }),
        ]),
        ui.field({
          key: "prompt",
          editor: promptEditor,
          w: "full",
          multiline: true,
          minH: 160,
          maxH: 300,
          placeholder: tr("compose.promptPlaceholder"),
          onSubmit: view.Handler(() => task.spawn(() => saveForm(false))),
        }),
      ]),
    );

    rows.push(
      ui.col({ key: "title-wrap", w: "full", gap: 8 }, [
        ui.row({ key: "label-row", w: "full", align: "center", gap: 8 }, [
          ui.text(tr("compose.titleLabel"), { key: "label", ...T_HEADING, color: "text-chrome", noWrap: true }),
          ui.text(tr("compose.titleHint"), {
            key: "hint",
            ...T_NOTE,
            color: "text-faint",
            grow: 1,
            shrink: true,
            minW: 0,
            truncate: true,
          }),
        ]),
        ui.field({
          key: "title",
          editor: titleEditor,
          w: "full",
          placeholder: tr("compose.titlePlaceholder"),
          clearable: true,
        }),
      ]),
    );

    const optionsCard: (UiNode | null)[] = [
      composeOptionRow(view, {
        key: "project-trigger",
        icon: "folder",
        label: "Project",
        value: projectValue,
        description: projectDesc,
        onPress: () => openProjectPicker("form"),
      }),
      hairline("opt-div-1"),
      composeOptionRow(view, {
        key: "model-trigger",
        icon: "models",
        label: "Model",
        value: modelValue,
        description: modelDesc,
        onPress: () => openModelPicker(),
        disabled: !project,
      }),
    ];

    if (model && variants.length) {
      optionsCard.push(hairline("opt-div-2"));
      optionsCard.push(
        ui.col({ key: "effort-block", w: "full", gap: 8, px: 12, py: 10 }, [
          ui.row({ key: "effort-head", w: "full", align: "center", gap: 6 }, [
            ui.icon("brain", { key: "ic", size: 16, color: "icon-weak", shrink: false }),
            ui.text("Effort", { key: "label", ...T_NOTE, color: "text-muted", noWrap: true }),
            ui.text(tr("compose.effortHint"), {
              key: "hint",
              ...T_NOTE,
              color: "text-faint",
              grow: 1,
              shrink: true,
              minW: 0,
              truncate: true,
            }),
            ui.text(effortCurrent, { key: "cur", ...T_NOTE_MED, color: "text-muted", noWrap: true }),
          ]),
          ui.segmented({
            key: "effort",
            w: "full",
            items: effortItems,
            value: effortValue,
            showLabels: true,
            onChange: view.Handler((ev) => {
              const next = ev.value ?? "";
              chooseVariant(next === DEFAULT_VARIANT_ID ? "" : next);
            }),
          }),
        ]),
      );
    }

    rows.push(
      ui.col({ key: "options-wrap", w: "full", gap: 8 }, [
        ui.text(tr("compose.execution"), { key: "label", ...T_BODY, color: "text-muted" }),
        ui.col(
          {
            key: "options-card",
            w: "full",
            gap: 0,
            radius: 8,
            fill: "bg-base",
            border: "border-base",
            borderWidth: 0.5,
            clip: 8,
          },
          optionsCard,
        ),
      ]),
    );

    if (form.error) {
      rows.push(
        ui.row({ key: "error", w: "full", gap: 6, align: "start", role: "alert" }, [
          ui.icon("circle-exclamation", { key: "ic", size: 14, color: "status-danger", shrink: false }),
          ui.text(form.error, {
            key: "txt",
            ...T_BODY,
            color: "status-danger",
            wrap: true,
            grow: 1,
            shrink: true,
            minW: 0,
          }),
        ]),
      );
    }

    const formCol = ui.col(
      {
        key: "form",
        w: "full",
        maxW: 640,
        grow: 1,
        minH: 0,
        gap: 20,
        px: 16,
        py: 16,
        scrollY: true,
      },
      rows,
    );

    const footer = ui.row({ key: "footer", w: "full", align: "center", gap: 8, px: 14, py: 10 }, [
      ui.text(tr("compose.saveShortcut"), {
        key: "hint",
        ...T_NOTE,
        color: "text-faint",
        grow: 1,
        shrink: true,
        minW: 0,
        truncate: true,
      }),
      ui.button({
        key: "cancel",
        text: tr("common.cancel"),
        variant: "ghost",
        size: "normal",
        onPress: view.Handler(() => closeCompose()),
      }),
      ui.button({
        key: "save",
        text: editing ? tr("common.save") : tr("action.newTask"),
        variant: "neutral",
        size: "normal",
        disabled: form.saving,
        onPress: view.Handler(() => task.spawn(() => saveForm(false))),
      }),
      ui.button({
        key: "save-run",
        text: editing ? tr("compose.saveAndRun") : tr("compose.createAndRun"),
        icon: "arrow-right",
        variant: "contrast",
        size: "normal",
        loading: form.saving,
        onPress: view.Handler(() => task.spawn(() => saveForm(true))),
      }),
    ]);

    return ui.col({ key: "compose-screen", w: "full", h: "full", gap: 0 }, [
      header,
      hairline("sep-1"),
      ui.row({ key: "center", w: "full", grow: 1, minH: 0, justify: "center", align: "stretch" }, [formCol]),
      hairline("sep-2"),
      footer,
    ]);
  }

  // ------------------------------ pickers / modal (overlay trong c?a s?) ---

  function optionRow(
    view: View,
    key: string,
    title: string,
    subtitle: string,
    selected: boolean,
    onPress: () => void,
    leading: UiNode,
  ): UiNode {
    return ui.option(
      {
        key,
        selected,
        direction: "row",
        w: "full",
        px: 8,
        py: 5,
        gap: 8,
        radius: 6,
        align: "center",
        hover: "surface-hover",
        press: "surface-press",
        hoverTransition: "instant",
        onPress: view.Handler(() => onPress()),
      },
      [
        leading,
        ui.col({ key: "txt", grow: 1, shrink: true, minW: 0, gap: 1 }, [
          ui.text(title, {
            key: "title",
            ...T_LINE_MED,
            color: selected ? "text-strong" : "text-chrome",
            truncate: true,
          }),
          ui.text(subtitle, { key: "sub", ...T_NOTE, color: "text-muted", truncate: true }),
        ]),
        selected
          ? ui.icon("check", { key: "check", size: 14, color: "text-interactive", shrink: false })
          : ui.box({ key: "check-space", w: 14, h: 14, shrink: false }),
      ],
    );
  }

  function pickerMessage(icon: IconName, text: string, action?: UiNode): UiNode {
    return ui.col({ key: "picker-msg", w: "full", align: "center", gap: 8, py: 28, px: 16 }, [
      ui.icon(icon, { key: "ic", size: 20, color: "icon-weaker" }),
      ui.text(text, { key: "t", ...T_BODY, color: "text-muted", textAlign: "center", maxLines: 3 }),
      action ?? null,
    ]);
  }

  function buildAddProjectRow(view: View): UiNode {
    return ui.option(
      {
        key: "project-add",
        direction: "row",
        w: "full",
        px: 8,
        py: 5,
        gap: 8,
        radius: 6,
        align: "center",
        hover: "surface-hover",
        press: "surface-press",
        hoverTransition: "instant",
        onPress: view.Handler(() => openServerPicker("add")),
      },
      [
        ui.col({ key: "tile", w: 24, h: 24, center: true, shrink: false }, [
          ui.icon("plus", { key: "ic", size: 16, color: "icon-weak" }),
        ]),
        ui.text(tr("project.add"), {
          key: "title",
          ...T_LINE_MED,
          color: "text-chrome",
          grow: 1,
          shrink: true,
          minW: 0,
          truncate: true,
        }),
        ui.icon("chevron-right", { key: "chev", size: 14, color: "icon-weaker", shrink: false }),
      ],
    );
  }

  function projectOptionRow(view: View, p: ProjectItem, selected: boolean, onPress: () => void): UiNode {
    const remote = p.server !== LOCAL_SERVER;
    const badgeName = serverName(p.server);
    return ui.option(
      {
        key: `project-${Server.EncodeUri(p.server)}-${p.id}`,
        selected,
        direction: "row",
        w: "full",
        px: 8,
        py: 5,
        gap: 8,
        radius: 6,
        align: "center",
        hover: "surface-hover",
        press: "surface-press",
        hoverTransition: "instant",
        help: remote ? `${badgeName} · ${p.path}` : p.path,
        onPress: view.Handler(() => onPress()),
      },
      [
        letterTile(p.name, 24),
        ui.row({ key: "line", grow: 1, shrink: true, minW: 0, gap: 6, align: "center" }, [
          ui.text(p.name, {
            key: "title",
            ...T_LINE_MED,
            color: selected ? "text-strong" : "text-chrome",
            noWrap: true,
            shrink: true,
            truncate: true,
          }),
          remote
            ? ui.badge({ key: "server-badge", text: badgeName, icon: "terminal", variant: "neutral", shrink: false })
            : null,
          ui.text(p.path, {
            key: "path",
            ...T_NOTE,
            color: "text-muted",
            grow: 1,
            shrink: true,
            minW: 0,
            truncate: true,
          }),
        ]),
        selected
          ? ui.icon("check", { key: "check", size: 14, color: "text-interactive", shrink: false })
          : ui.box({ key: "check-space", w: 14, h: 14, shrink: false }),
      ],
    );
  }

  function serverOptionRow(view: View, server: ServerItem, onPress: () => void): UiNode {
    const stateText = serverStateLabel(server.state, server.health, tr);
    const errText =
      !stateText && catalog.projectsByServer[server.key]?.error ? tr("error.projects.loadShort") : "";
    return ui.row(
      {
        key: `server-${Server.EncodeUri(server.key)}`,
        w: "full",
        px: 10,
        py: 8,
        gap: 8,
        radius: 6,
        align: "center",
        role: "button",
        label: server.name,
        hover: "surface-hover",
        press: "surface-press",
        hoverTransition: "instant",
        onPress: view.Handler(() => onPress()),
      },
      [
        ui.icon(server.isLocal ? "monitor" : "terminal", {
          key: "ic",
          size: 16,
          color: server.isLocal ? "icon-base" : "icon-weak",
          shrink: false,
        }),
        ui.row({ key: "line", grow: 1, shrink: true, minW: 0, gap: 6, align: "center" }, [
          ui.serverIndicator({
            key: "ind",
            health: server.health,
            auth: server.state === "auth",
            connecting: server.state === "starting",
          }),
          ui.text(server.name, {
            key: "name",
            ...T_LINE_MED,
            color: "text-chrome",
            shrink: true,
            truncate: true,
          }),
          server.isLocal
            ? ui.text(tr("server.thisComputer"), { key: "hint", ...T_NOTE, color: "text-muted", noWrap: true, shrink: false })
            : null,
          stateText
            ? ui.text(stateText, { key: "state", ...T_NOTE, color: "text-faint", noWrap: true, shrink: false })
            : errText
              ? ui.text(errText, { key: "state", ...T_NOTE, color: "status-danger", noWrap: true, shrink: false })
              : null,
        ]),
        ui.icon("chevron-right", { key: "chev", size: 14, color: "icon-weaker", shrink: false }),
      ],
    );
  }

  function modalFrame(
    view: View,
    spec: {
      key: string;
      title: string;
      subtitle?: string;
      hint?: string;
      width: number;
      height?: number;
      maxH?: number;
      onBack?: () => void;
      children: (UiNode | null)[];
    },
  ): UiNode {
    const head: (UiNode | null)[] = [];
    if (spec.onBack) {
      head.push(
        ui.iconButton({
          key: "modal-back",
          icon: "arrow-left",
          size: "normal",
          variant: "ghost-muted",
          help: tr("common.back"),
          onPress: view.Handler(() => spec.onBack!()),
        }),
      );
    }
    // Header chuẩn của host (title 15pt + description); hideClose vì overlay này tự quản lý việc đóng.
    head.push(
      ui.dialogHeader({
        key: "modal-header",
        title: spec.title,
        description: spec.subtitle,
        hideClose: true,
        wrapTitle: false,
        grow: 1,
        minW: 0,
      }),
    );
    if (spec.hint) {
      head.push(ui.text(spec.hint, { key: "modal-hint", ...T_NOTE, color: "text-faint", noWrap: true, shrink: false }));
    }
    head.push(
      ui.iconButton({
        key: "modal-close",
        icon: "xmark-small",
        size: "normal",
        variant: "ghost-muted",
        help: tr("common.close"),
        onPress: view.Handler(() => closeModal()),
      }),
    );
    return ui.col(
      {
        key: spec.key,
        w: "full",
        maxW: spec.width,
        h: spec.height,
        maxH: spec.maxH,
        minH: 180,
        shrink: spec.height === undefined,
        gap: 0,
        radius: 12,
        fill: "bg-base",
        border: "border-base",
        borderWidth: 0.5,
        shadow: "overlay",
        clip: 12,
      },
      [
        ui.row({ key: "modal-head", w: "full", shrink: false, align: "center", gap: 8, px: 14, py: 10 }, head),
        hairline("modal-rule"),
        ui.col(
          { key: "modal-body", w: "full", grow: 1, minH: 0, shrink: true, px: 14, py: 12, gap: 0 },
          spec.children,
        ),
      ],
    );
  }

  function buildProjectModal(view: View, maxH: number): UiNode {
    const q = fold(projectQuery);
    const scope = projectServerScope;
    const scopeServer = scope ? serverByKey(scope) : undefined;
    const all = scope ? catalog.projects.filter((p) => p.server === scope) : catalog.projects;
    const filtered = q
      ? all.filter((p) => {
          const s = serverByKey(p.server);
          return fold(`${p.name} ${p.path} ${s ? `${s.name} ${s.label}` : ""}`).includes(q);
        })
      : all;
    const selectedKey = pickerFor === "filter" ? filterProjectKey : form.projectKey;

    const rows: (UiNode | null)[] = [];
    let projectRows = 0;
    const pushProject = (p: ProjectItem) => {
      rows.push(projectOptionRow(view, p, p.key === selectedKey, () => chooseProject(p.key)));
      projectRows++;
    };

    if (scope) {
      const stateText = scopeServer ? serverStateLabel(scopeServer.state, scopeServer.health, tr) : "";
      const errText =
        !stateText && scopeServer && catalog.projectsByServer[scopeServer.key]?.error
          ? tr("error.projects.loadShort")
          : "";
      rows.push(
        ui.row({ key: "scope-bar", w: "full", px: 8, py: 5, gap: 6, align: "center" }, [
          ui.icon(scopeServer && scopeServer.isLocal ? "monitor" : "terminal", {
            key: "ic",
            size: 14,
            color: "icon-weak",
            shrink: false,
          }),
          ui.text(scopeServer ? scopeServer.name : serverName(scope), {
            key: "t",
            ...T_NOTE_MED,
            color: "text-muted",
            grow: 1,
            shrink: true,
            minW: 0,
            truncate: true,
          }),
          scopeServer && scopeServer.isLocal
            ? ui.text(tr("server.thisComputer"), { key: "hint", ...T_NOTE, color: "text-faint", noWrap: true, shrink: false })
            : null,
          stateText
            ? ui.text(stateText, { key: "state", ...T_NOTE, color: "text-faint", noWrap: true, shrink: false })
            : errText
              ? ui.text(errText, { key: "state", ...T_NOTE, color: "status-danger", noWrap: true, shrink: false })
              : null,
          ui.iconButton({
            key: "scope-clear",
            icon: "xmark-small",
            size: "small",
            variant: "ghost-muted",
            help: tr("project.showAllServers"),
            onPress: view.Handler(() => {
              projectServerScope = "";
              bump();
            }),
          }),
        ]),
      );
    }

    if (pickerFor === "filter") {
      rows.push(
        optionRow(
          view,
          "project-all",
          tr("filter.allProjects"),
          tr("filter.allProjectsDesc"),
          filterProjectKey === "",
          () => chooseProject(""),
          glyphTile("folder", 24),
        ),
      );
    }

    if (q) {
      for (const p of filtered.slice().sort(compareProjectsByUpdated)) pushProject(p);
    } else {
      for (const p of filtered.slice().sort(compareProjectsByUpdated)) pushProject(p);

      rows.push(
        ui.option(
          {
            key: "project-other",
            direction: "row",
            w: "full",
            px: 8,
            py: 5,
            gap: 8,
            radius: 6,
            align: "center",
            hover: "surface-hover",
            press: "surface-press",
            hoverTransition: "instant",
            onPress: view.Handler(() => openServerPicker("browse")),
          },
          [
            glyphTile("server", 24),
            ui.col({ key: "txt", grow: 1, shrink: true, minW: 0, gap: 1 }, [
              ui.text(tr("project.others"), { key: "title", ...T_LINE_MED, color: "text-chrome", truncate: true }),
              ui.text(tr("project.otherDesc"), {
                key: "sub",
                ...T_NOTE,
                color: "text-muted",
                truncate: true,
              }),
            ]),
            ui.icon("chevron-right", { key: "chev", size: 14, color: "icon-weaker", shrink: false }),
          ],
        ),
      );
    }

    if (!projectRows) {
      const retryAll = ui.button({
        key: "retry-projects",
        text: tr("common.retry"),
        size: "small",
        variant: "neutral",
        onPress: view.Handler(() => task.spawn(() => refreshCatalog(false))),
      });
      if (q) {
        rows.push(pickerMessage("magnifying-glass", tr("project.noMatch")));
      } else if (scope) {
        const st = catalog.projectsByServer[scope];
        if (!scopeServer) {
          rows.push(pickerMessage("server", tr("project.serverGone")));
        } else if (scopeServer.state !== "ready") {
          rows.push(
            pickerMessage(
              "server",
              tr("projects.notReady", {
                server: scopeServer.name,
                state: serverStateLabel(scopeServer.state, scopeServer.health, tr),
              }),
              retryAll,
            ),
          );
        } else if (st?.loading && !st.loaded) {
          rows.push(pickerMessage("folder", tr("project.loading")));
        } else if (st?.error) {
          rows.push(pickerMessage("circle-exclamation", st.error, retryAll));
        } else {
          rows.push(
            pickerMessage(
              "folder",
              tr("project.emptyServer"),
            ),
          );
        }
      } else if (anyProjectsLoading() && !catalog.projects.length) {
        rows.push(pickerMessage("folder", tr("project.loading")));
      } else if (projectErrorSummary() && !catalog.projects.length) {
        rows.push(pickerMessage("circle-exclamation", projectErrorSummary(), retryAll));
      } else if (!catalog.projects.length) {
        rows.push(
          pickerMessage("folder", tr("project.empty")),
        );
      }
    }

    const body = ui.col({ key: "project-dialog", w: "full", grow: 1, minH: 0, gap: 10 }, [
      ui.field({
        key: "project-search",
        editor: projectSearchEditor,
        placeholder: tr("project.searchPlaceholder"),
        icon: "magnifying-glass",
        size: "large",
        clearable: true,
        w: "full",
      }),
      ui.col(
        {
          key: "project-card",
          w: "full",
          grow: 1,
          minH: 0,
          shrink: true,
          gap: 0,
          radius: 8,
          fill: "surface-1",
          border: "border-weak",
          borderWidth: 0.5,
          clip: 8,
        },
        [
          ui.col({ key: "project-top", w: "full", shrink: false, pad: 4 }, [buildAddProjectRow(view)]),
          hairline("project-top-div"),
          ui.listbox(
            { key: "picker-list", w: "full", grow: 1, minH: 0, gap: 1, scrollY: true, pad: 4 },
            rows,
          ),
        ],
      ),
    ]);
    const hint = pickerFor === "filter"
      ? tr("count.projects", { count: all.length })
      : tr("count.projectsFiltered", { shown: filtered.length, total: all.length });
    return modalFrame(view, {
      key: "project-modal",
      title: pickerFor === "filter" ? tr("project.filterTitle") : tr("project.pickTitle"),
      hint,
      width: 620,
      height: Math.min(560, maxH),
      maxH,
      children: [body],
    });
  }

  function buildServerModal(view: View, maxH: number): UiNode {
    const q = fold(serverQuery);
    const servers = catalog.servers.filter((s) => {
      if (!q) return true;
      const extra = s.isLocal ? "may tinh nay this computer local may chu cuc bo" : "";
      return fold(`${s.name} ${s.label} ${extra}`).includes(q);
    });
    const rows: (UiNode | null)[] = [];
    for (const s of servers) rows.push(serverOptionRow(view, s, () => chooseServer(s.key)));
    if (!rows.length) {
      rows.push(pickerMessage("server", q ? tr("server.noMatch") : tr("server.empty")));
    }
    const body = ui.col({ key: "server-dialog", w: "full", gap: 10 }, [
      ui.field({
        key: "server-search",
        editor: serverSearchEditor,
        placeholder: tr("server.searchPlaceholder"),
        icon: "magnifying-glass",
        size: "large",
        clearable: true,
        w: "full",
      }),
      ui.text(
        serverPickerMode === "add" ? tr("server.pickForAdd") : tr("project.otherDesc"),
        { key: "hint", ...T_NOTE, color: "text-faint", px: 2 },
      ),
      ui.col(
        {
          key: "server-card",
          w: "full",
          shrink: true,
          minH: 0,
          radius: 8,
          fill: "surface-1",
          border: "border-weak",
          borderWidth: 0.5,
          clip: 8,
        },
        [
          ui.listbox(
            { key: "server-list", w: "full", shrink: true, minH: 0, maxH: 340, gap: 1, scrollY: true, pad: 4 },
            rows,
          ),
        ],
      ),
    ]);
    return modalFrame(view, {
      key: "server-modal",
      title: tr("server.pickTitle"),
      width: 520,
      maxH,
      onBack: () => {
        modal = "project";
        bump();
      },
      children: [body],
    });
  }

  function buildModelModal(view: View, maxH: number): UiNode {
    const project = findProject(form.projectKey);
    const state = project ? catalog.modelsByKey[modelCacheKey(project.server, project.path)] : undefined;
    const all = state?.models ?? [];
    const q = fold(modelQuery);
    const filtered = q ? all.filter((m) => fold(`${m.name} ${m.providerName} ${m.modelID}`).includes(q)) : all;

    type ModelListRow =
      | { kind: "group"; key: string; label: string }
      | { kind: "model"; key: string; model: ModelOption };

    const entries: ModelListRow[] = [];
    if (state?.loaded && filtered.length) {
      // Gom model theo provider, provider theo thứ tự tên.
      const groups: Record<string, ModelOption[]> = {};
      for (const m of filtered) {
        const list = groups[m.providerName] ?? (groups[m.providerName] = []);
        list.push(m);
      }
      const providerNames = Object.keys(groups).sort((a, b) => a.localeCompare(b));
      for (const providerName of providerNames) {
        entries.push({ kind: "group", key: `group-${providerName}`, label: providerName });
        for (const m of groups[providerName]) entries.push({ kind: "model", key: `model-${m.key}`, model: m });
      }
    }

    let listArea: UiNode;
    if (!project) {
      listArea = pickerMessage("folder", tr("model.noProject"));
    } else if (state?.loading && !state.loaded) {
      listArea = pickerMessage("models", tr("model.loading"));
    } else if (!state?.loaded) {
      listArea = pickerMessage(
        "circle-exclamation",
        state?.error || tr("model.loadError"),
        ui.button({
          key: "retry-models",
          text: tr("common.retry"),
          size: "small",
          variant: "neutral",
          onPress: view.Handler(() => retryModels(project)),
        }),
      );
    } else if (!filtered.length) {
      listArea = pickerMessage(
        "magnifying-glass",
        all.length ? tr("model.noMatch") : tr("error.models.none"),
      );
    } else {
      // Danh sách model có thể rất dài: dùng virtualList của host, chỉ dựng các dòng đang thấy.
      listArea = ui.listbox(
        { key: "picker-list", w: "full", grow: 1, minH: 0, pad: 4 },
        [
          ui.virtualList({
            key: "model-vlist",
            w: "full",
            grow: 1,
            minH: 0,
            count: entries.length,
            estimatedRowHeight: 44,
            version: `${modelQuery}|${form.modelKey}|${I18n.Locale().id}|${catalogVersion}`,
            rowKey: (index) => entries[index].key,
            renderRow: (index) => {
              const entry = entries[index];
              if (entry.kind === "group") {
                return ui.text(entry.label, {
                  key: entry.key,
                  ...T_NOTE_MED,
                  color: "text-faint",
                  px: 8,
                  pt: 8,
                  pb: 3,
                  noWrap: true,
                  truncate: true,
                });
              }
              const m = entry.model;
              return optionRow(
                view,
                entry.key,
                m.name,
                m.modelID,
                m.key === form.modelKey,
                () => chooseModel(m.key),
                letterTile(m.providerName, 24),
              );
            },
          }),
        ],
      );
    }

    const body = ui.col({ key: "model-dialog", w: "full", grow: 1, minH: 0, gap: 10 }, [
      ui.field({
        key: "model-search",
        editor: modelSearchEditor,
        placeholder: tr("model.searchPlaceholder"),
        icon: "magnifying-glass",
        size: "large",
        clearable: true,
        w: "full",
      }),
      ui.col(
        {
          key: "model-card",
          w: "full",
          grow: 1,
          minH: 0,
          shrink: true,
          radius: 8,
          fill: "surface-1",
          border: "border-weak",
          borderWidth: 0.5,
          clip: 8,
        },
        [listArea],
      ),
    ]);
    return modalFrame(view, {
      key: "model-modal",
      title: tr("model.title"),
      hint: project ? tr("model.count", { shown: filtered.length, total: all.length }) : "",
      width: 620,
      height: Math.min(540, maxH),
      maxH,
      children: [body],
    });
  }

  function buildModalOverlay(view: View, opts: RenderOpts): UiNode | null {
    if (!modal) return null;
    const maxH = 560;
    let card: UiNode;
    if (modal === "project") card = buildProjectModal(view, maxH);
    else if (modal === "server") card = buildServerModal(view, maxH);
    else card = buildModelModal(view, maxH);
    return ui.col(
      {
        key: "modal-layer",
        pin: { left: 0, top: 0, right: 0, bottom: 0 },
        w: "full",
        h: "full",
        justify: "center",
        align: "center",
        px: 24,
        py: 24,
        fill: view.dark ? "#00000080" : "#00000040",
      },
      [card],
    );
  }

  function buildSurface(
    view: View,
    opts: RenderOpts,
    tasks: KanbanTask[],
    live: Record<string, Session | null>,
  ): UiNode {
    // Trang Home: khối gọn theo phong cách danh sách Home của OpenCode (nhãn mục + panel
    // surface-1 có hàng tóm tắt); mọi thao tác soạn/sửa mở dialog Kanban cố định.
    if (opts.surface === "home") {
      const summary = tr("count.tasks", { count: tasks.length });
      const running = tasks.filter((t) => t.status === "doing").length;
      const queued = tasks.filter((t) => t.status === "queued").length;
      const header = buildHomeHeader(view, opts, summary, running, queued);
      if (homeCollapsed) return header;
      return ui.col({ key: "home-kanban", w: "full", gap: 8 }, [
        header,
        buildHomeBoard(view, opts, tasks, live),
      ]);
    }

    const inner: UiNode =
      screen === "compose" ? buildComposeScreen(view, opts) : buildBoardScreen(view, opts, tasks, live);

    // Host Dialog (fullscreen) đã lo khung + overlay cố định; thân dialog chỉ vẽ nội dung
    // và modal overlay của các bộ chọn (project / máy chủ / model) nằm gọn bên trong.
    return ui.col({ key: "dialog-root", w: "full", h: "full", fill: "bg-base", gap: 0 }, [
      inner,
      buildModalOverlay(view, opts),
    ]);
  }

  function renderKanban(view: View, opts: RenderOpts): UiNode | null {
    if (opts.surface === "home") {
      if (opts.directory) homeDirectory = opts.directory;
      if (opts.server) homeServer = opts.server;
    }
    if (opts.surface === "dialog" && opts.directory) boardDirectory = opts.directory;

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
      catalogVersion,
      formVersion,
      screen,
      searchQuery,
      filterProjectKey,
      pendingDelete,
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
      liveKey.join(","),
    ].join("|");

    return view.Memo(`kanban-${opts.surface}`, version, () => buildSurface(view, opts, tasks, live));
  }

  // --------------------------- contributions -------------------------------

  // Kanban mở dưới dạng dialog fullscreen của host: cố định trong cửa sổ OpenCode
  // (không phải cửa sổ phụ di chuyển tự do), dùng khung + overlay + phím Esc của host.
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
    render: (view, props) =>
      renderKanban(view, {
        surface: "home",
        directory: props.directory ?? "",
        server: props.server ?? "",
      }),
  });

  titlebar = ctx.AddTitlebarItem({
    id: "toggle",
    alwaysInTitlebar: true,
    show: () => ({
      icon: "checklist",
      label: "Kanban",
      title: tr("titlebar.toggle"),
      pressed: boardOpen && Dialog.IsOpen("board"),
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
        directory: boardDirectory || homeDirectory || routed?.directory || undefined,
      });
    },
  });

  // ----------------------------- wiring ------------------------------------

  ctx.Disposing.Connect(() => {
    clearPendingPick();
    if (reconcileTimer) {
      task.cancel(reconcileTimer);
      reconcileTimer = null;
    }
    try {
      App.SetBadge(0);
    } catch {
      // bỏ qua
    }
  });

  tasksStore.Changed.Connect(() => {
    changed.Fire();
    refreshTitlebar();
    syncBadge();
    processQueues();
    if (anyDoing()) requestReconcile(1.2);
  });

  prefsStore.Changed.Connect(() => {
    changed.Fire();
  });

  I18n.Changed.Connect(() => {
    changed.Fire();
    refreshTitlebar();
  });

  // Catalog model của host đổi (thêm/bớt provider/model): tải lại model của project đang soạn.
  Models.Changed.Connect(() => {
    task.spawn(async () => {
      if (screen === "compose") {
        const project = findProject(form.projectKey);
        if (project) await loadModelsFor(project, true);
      }
      bumpCatalog();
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
      changed.Fire();
      requestReconcile(1.2);
    }
  });

  Servers.Changed.Connect(() => {
    task.spawn(async () => {
      const changedServers = syncServers();
      if (!changedServers) return;
      await fetchProjects(false);
      // Host vừa chuyển sang server đã chọn trong hộp thoại "Open project": kiểm tra project mới.
      if (pendingPick) handlePickSignal();
      processQueues();
      if (anyDoing()) requestReconcile(0.8);
      bump();
    });
  });

  // Hộp thoại "Open project" gốc của OpenCode mở draft tab khi người dùng chọn thư mục:
  // đóng ngay draft tab đó, trả lại tab cũ rồi đọc lại project và tự chọn trong Kanban.
  Tabs.Changed.Connect(() => {
    if (pendingPick) handlePickSignal();
  });

  App.RouteChanged.Connect(() => {
    if (pendingPick) handlePickSignal();
  });

  searchEditor.Changed.Connect((text) => {
    searchQuery = text.trim();
    changed.Fire();
  });

  projectSearchEditor.Changed.Connect((text) => {
    projectQuery = text.trim();
    changed.Fire();
  });

  serverSearchEditor.Changed.Connect((text) => {
    serverQuery = text.trim();
    changed.Fire();
  });

  modelSearchEditor.Changed.Connect((text) => {
    modelQuery = text.trim();
    changed.Fire();
  });

  Server.Connected.Connect((connected) => {
    if (!connected) return;
    task.spawn(async () => {
      await refreshCatalog(false);
      processQueues();
      if (anyDoing()) requestReconcile(0.8);
    });
  });

  task.spawn(async () => {
    await refreshCatalog(false);
    processQueues();
    syncBadge();
    if (anyDoing()) requestReconcile(0.8);
  });
});
