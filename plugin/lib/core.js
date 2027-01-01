// Pure helpers for plugin/init.ts, loaded via require("./lib/core.js").
// Plain CommonJS JavaScript (no TypeScript syntax) so the host runtime can load it without a compiler.
// Must stay free of host UI/service dependencies so tests/ can run it under plain Node.

module.exports = (() => {
  // ------------------------------- paths -----------------------------------

  function isWindowsDrivePath(value) {
    return value.length >= 2 && /^[a-zA-Z]:/.test(value);
  }

  /** Windows-style paths (drive letter, UNC, or backslash) are matched case-insensitively. */
  function isWindowsStylePath(value) {
    return isWindowsDrivePath(value) || value.startsWith("//") || value.includes("\\");
  }

  /** Collapses duplicate slashes except a leading UNC "//" (both slashes are significant there). */
  function normalizePathInput(input) {
    const value = (input || "").replace(/\\/g, "/");
    const collapse = (s) => {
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

  function pathRoot(input) {
    const value = normalizePathInput(input);
    if (value.startsWith("//")) {
      const parts = value.slice(2).split("/");
      return parts[0] && parts[1] ? `//${parts[0]}/${parts[1]}` : "//";
    }
    if (value.startsWith("/")) return "/";
    if (/^[a-zA-Z]:\//.test(value)) return value.slice(0, 3);
    return "";
  }

  function canonicalPath(input) {
    const value = normalizePathInput(input);
    if (!value) return "";
    const root = pathRoot(value);
    const out = [];
    for (const part of value.slice(root.length).split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") out.pop();
      else out.push(part);
    }
    if (!out.length) return root;
    const prefix = root ? (root.endsWith("/") ? root : `${root}/`) : "";
    return prefix + out.join("/");
  }

  function comparePaths(a, b) {
    const x = canonicalPath(a || "");
    const y = canonicalPath(b || "");
    if (isWindowsStylePath(a || "") || isWindowsStylePath(b || "")) {
      return [x.toLowerCase(), y.toLowerCase()];
    }
    return [x, y];
  }

  function samePath(a, b) {
    const [x, y] = comparePaths(a, b);
    return !!x && x === y;
  }

  function isAncestorPath(parent, child) {
    if (parent === "/") return child.startsWith("/") && !child.startsWith("//");
    if (parent === "//") return child.startsWith("//");
    const prefix = parent.endsWith("/") ? parent : `${parent}/`;
    return child.startsWith(prefix);
  }

  function pathsOverlap(a, b) {
    const [x, y] = comparePaths(a, b);
    if (!x || !y) return false;
    return x === y || isAncestorPath(x, y) || isAncestorPath(y, x);
  }

  function leafName(path) {
    const parts = (path || "").split(/[\\/]+/).filter((part) => part.length > 0);
    const last = parts.length ? parts[parts.length - 1] : "";
    if (!last || /^[a-zA-Z]:$/.test(last)) return "";
    return last;
  }

  /** Accepts both flat and `data`-wrapped /api/location responses (legacy API envelope). */
  function parseApiLocation(raw) {
    let root = raw;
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

  function fold(text) {
    let out = (text || "").replace(/[đĐ]/g, "d");
    try {
      out = out.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    } catch {
      // Environment does not support normalize: fall back to basic accent-insensitive matching.
    }
    return out.toLowerCase();
  }

  function initialOf(text) {
    const trimmed = (text || "").trim();
    if (!trimmed) return "?";
    return Array.from(trimmed)[0].toUpperCase();
  }

  function deriveTitle(prompt, fallback = "Task") {
    const firstLine =
      prompt
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0) ?? fallback;
    return firstLine.length > 64 ? `${firstLine.slice(0, 61)}...` : firstLine;
  }

  function previewText(prompt) {
    const flat = prompt.replace(/\s+/g, " ").trim();
    return flat.length > 240 ? `${flat.slice(0, 237)}...` : flat;
  }

  // ------------------------------- models ----------------------------------

  const VARIANT_LABELS = {
    none: "None",
    minimal: "Minimal",
    low: "Low",
    medium: "Medium",
    high: "High",
    xhigh: "XHigh",
    max: "Max",
  };

  function modelKeyOf(providerID, modelID) {
    return `${providerID}::${modelID}`;
  }

  function projectKeyOf(server, id) {
    return `${server}\n${id}`;
  }

  function modelCacheKey(server, directory) {
    return `${server}\n${directory}`;
  }

  function variantLabel(id, fallback = "Default") {
    if (!id) return fallback;
    if (Object.prototype.hasOwnProperty.call(VARIANT_LABELS, id)) return VARIANT_LABELS[id];
    return id.charAt(0).toUpperCase() + id.slice(1);
  }

  function snapshotModel(model, variant) {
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

  function normalizeModels(raw, infoOf, t) {
    const seen = new Set();
    const out = [];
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
      const info = infoOf(m.providerID, modelID) ?? {};
      const providerName = (info.providerName && info.providerName.trim()) || m.providerID;
      const name = (m.name && m.name.trim()) || (info.modelName && info.modelName.trim()) || modelID;
      const variants = [];
      const seenVariant = new Set();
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

  function hasBusyConflict(tasks, starting, taskID, serverKey, directory, serverOf) {
    for (const task of tasks) {
      if (task.id === taskID) continue;
      const active = task.status === "doing" || starting.has(task.id);
      if (active && serverOf(task) === serverKey && pathsOverlap(task.directory, directory)) {
        return true;
      }
    }
    return false;
  }

  function queuedRank(task) {
    const hasOrder = typeof task.queueOrder === "number" && Number.isFinite(task.queueOrder);
    const value = hasOrder ? task.queueOrder : (task.queuedAt ?? task.updatedAt ?? 0);
    // Legacy queued tasks (no queueOrder) were queued earlier than any explicitly ordered task.
    return { ordered: hasOrder ? 1 : 0, value };
  }

  function compareQueued(a, b) {
    const ra = queuedRank(a);
    const rb = queuedRank(b);
    if (ra.ordered !== rb.ordered) return ra.ordered - rb.ordered;
    return ra.value - rb.value;
  }

  /** Renumbers queued tasks 1..n in their current order and drops stale queueOrder from other lanes. */
  function normalizeQueued(tasks) {
    const queued = tasks.filter((t) => t.status === "queued").sort(compareQueued);
    const order = new Map(queued.map((t, index) => [t.id, index + 1]));
    return tasks.map((t) => {
      if (t.status !== "queued") return t.queueOrder === undefined ? t : { ...t, queueOrder: undefined };
      const next = order.get(t.id);
      return t.queueOrder === next ? t : { ...t, queueOrder: next };
    });
  }

  /** Transitions task `id` to queued at the end of the queue. */
  function appendToQueue(tasks, id, now) {
    const normalized = normalizeQueued(tasks);
    const queuedCount = normalized.filter((t) => t.status === "queued" && t.id !== id).length;
    return normalized.map((t) =>
      t.id === id
        ? {
            ...t,
            status: "queued",
            queuedAt: now,
            queueOrder: queuedCount + 1,
            error: undefined,
            finishedAt: undefined,
            updatedAt: now,
          }
        : t,
    );
  }

  /** Moves a queued task by `delta` positions; returns null when the move is not possible. */
  function moveQueuedTask(tasks, id, delta) {
    const queued = tasks
      .filter((t) => t.status === "queued")
      .sort(compareQueued)
      .map((t) => t.id);
    const index = queued.indexOf(id);
    if (index < 0) return null;
    const target = index + delta;
    if (target < 0 || target >= queued.length || target === index) return null;
    const swapped = queued[index];
    queued[index] = queued[target];
    queued[target] = swapped;
    const order = new Map(queued.map((taskID, i) => [taskID, i + 1]));
    return tasks.map((t) => {
      if (t.status !== "queued") return t.queueOrder === undefined ? t : { ...t, queueOrder: undefined };
      const next = order.get(t.id);
      return t.queueOrder === next ? t : { ...t, queueOrder: next };
    });
  }

  function compareTasksInColumn(lane, a, b) {
    if (lane === "doing") return (a.startedAt ?? 0) - (b.startedAt ?? 0);
    if (lane === "queued") return compareQueued(a, b);
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  }

  function homeTaskOrder(tasks) {
    const rank = { doing: 0, queued: 1, todo: 2, failed: 3, done: 4 };
    return tasks.slice().sort((a, b) => {
      const r = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      if (r !== 0) return r;
      const lane = a.status === "doing" ? "doing" : a.status === "queued" ? "queued" : "todo";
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
    compareQueued,
    normalizeQueued,
    appendToQueue,
    moveQueuedTask,
    compareTasksInColumn,
    homeTaskOrder,
  };
})();
