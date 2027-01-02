const { pathsOverlap } = require("./paths.js");

const tasks = (() => {
  function hasBusyConflict(taskList, starting, taskID, serverKey, directory, serverOf) {
    for (const task of taskList) {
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

  function normalizeQueued(taskList) {
    const queued = taskList.filter((t) => t.status === "queued").sort(compareQueued);
    const order = new Map(queued.map((t, index) => [t.id, index + 1]));
    return taskList.map((t) => {
      if (t.status !== "queued") return t.queueOrder === undefined ? t : { ...t, queueOrder: undefined };
      const next = order.get(t.id);
      return t.queueOrder === next ? t : { ...t, queueOrder: next };
    });
  }

  function appendToQueue(taskList, id, now) {
    const normalized = normalizeQueued(taskList);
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

  function moveQueuedTask(taskList, id, delta) {
    const queued = taskList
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
    return taskList.map((t) => {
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

  function homeTaskOrder(taskList) {
    const rank = { doing: 0, queued: 1, todo: 2, failed: 3, done: 4 };
    return taskList.slice().sort((a, b) => {
      const r = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      if (r !== 0) return r;
      const lane = a.status === "doing" ? "doing" : a.status === "queued" ? "queued" : "todo";
      return compareTasksInColumn(lane, a, b);
    });
  }

  function planQueuedStarts(taskList, starting, isServerReady, serverOf) {
    const queued = taskList.filter((t) => t.status === "queued").sort(compareQueued);
    const planned = [];
    const ids = [];
    for (const item of queued) {
      const serverKey = serverOf(item);
      if (!isServerReady(serverKey)) continue;
      if (hasBusyConflict(taskList, starting, item.id, serverKey, item.directory, serverOf)) continue;
      if (planned.some((p) => p.server === serverKey && pathsOverlap(p.dir, item.directory))) continue;
      planned.push({ server: serverKey, dir: item.directory });
      ids.push(item.id);
    }
    return ids;
  }

  return {
    hasBusyConflict,
    compareQueued,
    normalizeQueued,
    appendToQueue,
    moveQueuedTask,
    compareTasksInColumn,
    homeTaskOrder,
    planQueuedStarts,
  };
})();

module.exports = tasks;
