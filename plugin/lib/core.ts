// Pure helpers for plugin/init.ts, loaded by the host via require("./lib/core").
// Must stay free of host UI/service dependencies so tests/ can run it under plain Node.

module.exports = (() => {
  // ------------------------------- types -----------------------------------

  interface ApiLocationProjectLike {
    id?: string;
    directory?: string;
    canonical?: string;
    name?: string;
    vcs?: string;
    time?: { created?: number; updated?: number; active?: number };
  }

  interface ApiLocationLike {
    directory?: string;
    project?: ApiLocationProjectLike;
    data?: ApiLocationLike;
  }

  interface ApiModelLike {
    id?: string;
    modelID?: string;
    providerID?: string;
    name?: string;
    type?: string;
    enabled?: boolean;
    variants?: Array<{ id?: string }>;
    experimental?: { defaultVariant?: string };
  }

  interface ModelInfoLike {
    providerName?: string;
    modelName?: string;
  }

  interface TaskModelLike {
    key: string;
    providerID: string;
    modelID: string;
    name: string;
    providerName: string;
    variant?: string;
    variantName?: string;
  }

  interface VariantOptionLike {
    id: string;
    label: string;
  }

  interface NormalizedModel extends TaskModelLike {
    label: string;
    variants: VariantOptionLike[];
    defaultVariant: string;
  }

  type TranslateLike = (key: string, args?: Record<string, string | number>) => string;

  // ------------------------------- paths -----------------------------------

  function isWindowsDrivePath(value: string): boolean {
    return value.length >= 2 && /^[a-zA-Z]:/.test(value);
  }

  /** Windows-style paths (drive letter, UNC, or backslash) are matched case-insensitively. */
  function isWindowsStylePath(value: string): boolean {
    return isWindowsDrivePath(value) || value.startsWith("//") || value.includes("\\");
  }

  /** Collapses duplicate slashes except a leading UNC "//" (both slashes are significant there). */
  function normalizePathInput(input: string): string {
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

  function pathRoot(input: string): string {
    const value = normalizePathInput(input);
    if (value.startsWith("//")) {
      const parts = value.slice(2).split("/");
      return parts[0] && parts[1] ? `//${parts[0]}/${parts[1]}` : "//";
    }
    if (value.startsWith("/")) return "/";
    if (/^[a-zA-Z]:\//.test(value)) return value.slice(0, 3);
    return "";
  }

  function canonicalPath(input: string): string {
    const value = normalizePathInput(input);
    if (!value) return "";
    const root = pathRoot(value);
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

  function comparePaths(a: string, b: string): [string, string] {
    const x = canonicalPath(a || "");
    const y = canonicalPath(b || "");
    if (isWindowsStylePath(a || "") || isWindowsStylePath(b || "")) {
      return [x.toLowerCase(), y.toLowerCase()];
    }
    return [x, y];
  }

  function samePath(a: string, b: string): boolean {
    const [x, y] = comparePaths(a, b);
    return !!x && x === y;
  }

  function isAncestorPath(parent: string, child: string): boolean {
    if (parent === "/") return child.startsWith("/") && !child.startsWith("//");
    if (parent === "//") return child.startsWith("//");
    const prefix = parent.endsWith("/") ? parent : `${parent}/`;
    return child.startsWith(prefix);
  }

  function pathsOverlap(a: string, b: string): boolean {
    const [x, y] = comparePaths(a, b);
    if (!x || !y) return false;
    return x === y || isAncestorPath(x, y) || isAncestorPath(y, x);
  }

  function leafName(path: string): string {
    const parts = (path || "").split(/[\\/]+/).filter((part) => part.length > 0);
    const last = parts.length ? parts[parts.length - 1] : "";
    if (!last || /^[a-zA-Z]:$/.test(last)) return "";
    return last;
  }

  /** Accepts both flat and `data`-wrapped /api/location responses (legacy API envelope). */
  function parseApiLocation(raw: ApiLocationLike | undefined): {
    location: string;
    projectDirectory: string;
    project?: ApiLocationProjectLike;
  } {
    let root: ApiLocationLike | undefined = raw;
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

  // -------------------------------- text -----------------------------------

  function fold(text: string): string {
    let out = (text || "").replace(/[đĐ]/g, "d");
    try {
      out = out.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    } catch {
      // Environment does not support normalize: fall back to basic accent-insensitive matching.
    }
    return out.toLowerCase();
  }

  function initialOf(text: string): string {
    const trimmed = (text || "").trim();
    if (!trimmed) return "?";
    return Array.from(trimmed)[0].toUpperCase();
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

  // ------------------------------- models ----------------------------------

  const VARIANT_LABELS: Record<string, string> = {
    none: "None",
    minimal: "Minimal",
    low: "Low",
    medium: "Medium",
    high: "High",
    xhigh: "XHigh",
    max: "Max",
  };

  function modelKeyOf(providerID: string, modelID: string): string {
    return `${providerID}::${modelID}`;
  }

  function projectKeyOf(server: string, id: string): string {
    return `${server}\n${id}`;
  }

  function modelCacheKey(server: string, directory: string): string {
    return `${server}\n${directory}`;
  }

  function variantLabel(id: string | undefined, fallback = "Default"): string {
    if (!id) return fallback;
    if (Object.prototype.hasOwnProperty.call(VARIANT_LABELS, id)) return VARIANT_LABELS[id];
    return id.charAt(0).toUpperCase() + id.slice(1);
  }

  function snapshotModel(model: TaskModelLike, variant: string): TaskModelLike {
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

  function normalizeModels(
    raw: ApiModelLike[],
    infoOf: (providerID: string, modelID: string) => ModelInfoLike | undefined,
    t: TranslateLike,
  ): NormalizedModel[] {
    const seen = new Set<string>();
    const out: NormalizedModel[] = [];
    const defaultLabel = t("variant.default");
    for (const m of Array.isArray(raw) ? raw : []) {
      if (!m || typeof m.providerID !== "string" || m.enabled === false) continue;
      if (m.type && m.type !== "chat") continue;
      const modelID = typeof m.modelID === "string" && m.modelID ? m.modelID : typeof m.id === "string" ? m.id : "";
      if (!modelID) continue;
      const key = modelKeyOf(m.providerID, modelID);
      if (seen.has(key)) continue;
      seen.add(key);
      // Model/provider names come from the host catalog (Models.Get); the server API only provides a fallback name.
      const info: ModelInfoLike = infoOf(m.providerID, modelID) ?? {};
      const providerName = (info.providerName && info.providerName.trim()) || m.providerID;
      const name = (m.name && m.name.trim()) || (info.modelName && info.modelName.trim()) || modelID;
      const variants: VariantOptionLike[] = [];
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

  // -------------------------------- tasks ----------------------------------

  interface TaskLike {
    id: string;
    status: string;
    directory: string;
    updatedAt?: number;
    startedAt?: number;
    queuedAt?: number;
  }

  function hasBusyConflict(
    tasks: TaskLike[],
    starting: { has(id: string): boolean },
    taskID: string,
    serverKey: string,
    directory: string,
    serverOf: (task: TaskLike) => string,
  ): boolean {
    for (const task of tasks) {
      if (task.id === taskID) continue;
      const active = task.status === "doing" || starting.has(task.id);
      if (active && serverOf(task) === serverKey && pathsOverlap(task.directory, directory)) {
        return true;
      }
    }
    return false;
  }

  type TaskLane = "todo" | "queued" | "doing" | "done";

  function compareTasksInColumn(lane: TaskLane, a: TaskLike, b: TaskLike): number {
    if (lane === "doing") return (a.startedAt ?? 0) - (b.startedAt ?? 0);
    if (lane === "queued") return (a.queuedAt ?? a.updatedAt ?? 0) - (b.queuedAt ?? b.updatedAt ?? 0);
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  }

  function homeTaskOrder<T extends TaskLike>(tasks: T[]): T[] {
    const rank: Record<string, number> = { doing: 0, queued: 1, todo: 2, failed: 3, done: 4 };
    return tasks.slice().sort((a, b) => {
      const r = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      if (r !== 0) return r;
      const lane: TaskLane = a.status === "doing" ? "doing" : a.status === "queued" ? "queued" : "todo";
      return compareTasksInColumn(lane, a, b);
    });
  }

  return {
    isWindowsDrivePath,
    isWindowsStylePath,
    canonicalPath,
    pathRoot,
    samePath,
    pathsOverlap,
    leafName,
    parseApiLocation,
    fold,
    initialOf,
    deriveTitle,
    previewText,
    modelKeyOf,
    projectKeyOf,
    modelCacheKey,
    variantLabel,
    snapshotModel,
    normalizeModels,
    hasBusyConflict,
    compareTasksInColumn,
    homeTaskOrder,
  };
})();
