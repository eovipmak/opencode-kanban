const { samePath } = require("./paths.js");
const {
  PICK_RETRY_LIMIT,
  PICK_TIMEOUT_MS,
  PICK_SIGNAL_DELAY_S,
  PICK_RETRY_BASE_DELAY_S,
  PICK_RETRY_STEP_DELAY_S,
} = require("./schema.js");

function createNativePick({
  Tabs,
  Layout,
  System,
  task,
  tr,
  notify,
  catalog,
  fetchServerProjects,
  compareProjectsByUpdated,
  getPickerFor,
  setPickerFor,
  finishFilterPick,
  openBoard,
  closeBoard,
  chooseProject,
}) {
  let pendingPick = null;

  function clearPendingPick() {
    if (!pendingPick) return;
    if (pendingPick.timer) task.cancel(pendingPick.timer);
    pendingPick = null;
  }

  function schedulePendingPickCheck(delay) {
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

  function finishPendingPick(pending, picked) {
    if (pending.timer) task.cancel(pending.timer);
    pendingPick = null;
    setPickerFor(pending.forWhat);
    openBoard();
    if (pending.forWhat === "filter") {
      finishFilterPick(picked.key);
      return;
    }
    chooseProject(picked.key);
  }

  function snapshotTabs() {
    try {
      return (Tabs.List() ?? []).map((tab) => ({
        id: tab.id,
        kind: tab.kind === "draft" ? "draft" : "session",
        server: tab.server,
        directory: tab.directory ?? "",
        active: !!tab.active,
      }));
    } catch (err) {
      console.warn("[kanban] failed to read tab list", err);
      return [];
    }
  }

  // Host quirk: after a folder is picked, OpenProject opens a "new session" draft tab and switches
  // servers (an unblockable side effect). Detect that draft tab, close it, and restore the prior tab.
  function absorbPickDraft(pending) {
    if (pending.draftId) return true;
    const tabs = snapshotTabs();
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
        } catch (err) {
          console.warn("[kanban] failed to close host draft tab", err);
        }
        if (pending.prevActiveTab && pending.prevActiveTab !== tab.id) {
          try {
            Tabs.Focus(pending.prevActiveTab);
          } catch (err) {
            console.warn("[kanban] failed to restore previously active tab", err);
          }
        }
      }
      return true;
    }
    return false;
  }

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
    // No new draft tab yet (signals may arrive out of order): retry briefly.
    if (!pending.timer) schedulePendingPickCheck(PICK_SIGNAL_DELAY_S);
  }

  async function checkPendingPick() {
    const pending = pendingPick;
    if (!pending) return;
    if (pending.checks >= PICK_RETRY_LIMIT || System.Now() - pending.startedAt > PICK_TIMEOUT_MS) {
      clearPendingPick();
      return;
    }
    pending.checks++;
    absorbPickDraft(pending);
    const state = await fetchServerProjects(pending.server);
    if (pendingPick !== pending) return;
    if (pending.draftDir) {
      const byDir = state.projects.find((p) => p.server === pending.server && samePath(p.path, pending.draftDir));
      if (byDir) {
        finishPendingPick(pending, byDir);
        return;
      }
    }
    if (pending.before) {
      const changedProjects = state.projects.filter(
        (p) => pending.before[p.id] === undefined || p.updatedAt > pending.before[p.id],
      );
      if (changedProjects.length) {
        changedProjects.sort(compareProjectsByUpdated);
        finishPendingPick(pending, changedProjects[0]);
        return;
      }
    }
    if (pendingPick === pending) {
      schedulePendingPickCheck(PICK_RETRY_BASE_DELAY_S + PICK_RETRY_STEP_DELAY_S * pending.checks);
    }
  }

  // Remote servers use OpenCode's native "Open project" dialog (Layout.OpenProject) instead of a
  // custom picker; the Kanban dialog must close for it to show fixed in the main window.
  function startNativeProjectPick(serverKey) {
    const state = catalog.projectsByServer[serverKey];
    let before = null;
    if (state?.loaded) {
      before = {};
      for (const p of state.projects) before[p.id] = p.updatedAt;
    }
    const beforeTabs = snapshotTabs();
    const prevActiveTab = beforeTabs.find((tab) => tab.active)?.id ?? "";
    clearPendingPick();
    const pending = {
      server: serverKey,
      forWhat: getPickerFor(),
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
    // If the server's project list isn't loaded yet, take the comparison baseline while the user picks.
    if (before === null) {
      task.spawn(async () => {
        const loaded = await fetchServerProjects(serverKey);
        if (pendingPick === pending && pending.before === null) {
          const snapshot = {};
          for (const p of loaded.projects) snapshot[p.id] = p.updatedAt;
          pending.before = snapshot;
        }
      });
    }
  }

  return {
    startNativeProjectPick,
    handlePickSignal,
    clearPendingPick,
    isPending: () => !!pendingPick,
  };
}

module.exports = { createNativePick };
