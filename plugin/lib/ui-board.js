const { LOCAL_SERVER, DRAG_GROUP } = require("./schema.js");
const { previewText } = require("./text.js");

function createBoardUi({ ui, tr, I18n, kit, core, task, state, actions, catalog: catalogHelpers }) {
  const {
    T_HEADING,
    T_LINE_MED,
    T_NOTE,
    T_CARD_TITLE,
    T_CARD_BODY,
    hairline,
    statusDot,
    taskMetaText,
    taskProjectText,
    liveInfo,
    columnDefs,
    closeBoardButton,
    variantLabel,
  } = kit;
  const { findProject, serverName, taskServer } = catalogHelpers;

  function boardHeaderDescription(summary, running, queued) {
    const parts = [summary];
    if (running > 0) parts.push(tr("title.running", { count: running }));
    if (queued > 0) parts.push(tr("title.queued", { count: queued }));
    return parts.join(" · ");
  }

  function buildBoardHeader(view, opts, summary, running, queued, filterLabel) {
    return ui.col({ key: "header", w: "full", shrink: false, gap: 0 }, [
      // hideClose + custom close button keep boardOpen in sync with the host dialog.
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
        closeBoardButton(view, actions.closeBoard),
      ]),
      ui.row({ key: "toolbar", w: "full", align: "center", gap: 8, px: 16, pt: 2, pb: 10 }, [
        ui.field({
          key: "search",
          editor: state.editors.search,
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
          onPress: view.Handler(() => actions.openProjectPicker("filter")),
        }),
        filterLabel
          ? ui.iconButton({
              key: "clear-filter",
              icon: "xmark-small",
              size: "small",
              variant: "ghost-muted",
              help: tr("filter.clear"),
              onPress: view.Handler(() => {
                state.filterProjectKey = "";
                actions.bump();
              }),
            })
          : null,
        ui.spacer({ key: "sp" }),
        ui.iconButton({
          key: "settings",
          icon: "settings-gear",
          size: "normal",
          variant: "ghost-muted",
          help: tr("action.settings"),
          onPress: view.Handler(() => actions.openSettingsModal()),
        }),
        ui.iconButton({
          key: "refresh",
          icon: "refresh",
          size: "normal",
          variant: "ghost-muted",
          help: tr("action.reload"),
          onPress: view.Handler(() => task.spawn(() => actions.refreshCatalog(true))),
        }),
        ui.button({
          key: "new",
          text: tr("action.newTask"),
          icon: "plus",
          size: "normal",
          variant: "contrast",
          onPress: view.Handler(() => {
            const ctx = actions.getHomeContext();
            actions.composeNewFrom(opts.surface, ctx.directory || "", ctx.server || undefined);
          }),
        }),
      ]),
    ]);
  }

  function buildCard(view, opts, item, session, queue) {
    // Delete confirmation stays inline on the card; the host allows only one plugin dialog at a time.
    if (state.pendingDelete === item.id) {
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
              onPress: view.Handler(() => actions.askDelete(item.id)),
            }),
            ui.button({
              key: "confirm-delete",
              text: tr("common.delete"),
              size: "small",
              variant: "danger",
              onPress: view.Handler(() => task.spawn(() => actions.deleteTask(item.id))),
            }),
          ]),
        ],
      );
    }

    const metaServer = taskServer(item) === LOCAL_SERVER ? tr("card.localServer") : serverName(taskServer(item));
    const metaVariant = item.model.variant ? tr("card.metaVariant", { variant: variantLabel(item.model.variant) }) : "";
    const metaHelp = tr("card.metaHelp", {
      server: metaServer,
      directory: item.directory,
      provider: item.model.providerName,
      model: item.model.modelID,
      variant: metaVariant,
    });
    const children = [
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

    const footerLeft = [];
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

    if ((item.retryCount ?? 0) > 0) {
      footerLeft.push(
        ui.text(tr("card.retryAttempt", { count: item.retryCount ?? 0 }), {
          key: "retry-count",
          ...T_NOTE,
          color: "text-faint",
          noWrap: true,
          shrink: false,
        }),
      );
    }

    const actionNodes = [];
    if (item.status === "queued" && queue && queue.count > 1) {
      if (queue.index > 0) {
        actionNodes.push(
          ui.iconButton({
            key: "queue-up",
            icon: "arrow-up",
            size: "small",
            variant: "ghost-muted",
            help: tr("card.moveQueueUp"),
            onPress: view.Handler(() => actions.moveQueuedTask(item.id, -1)),
          }),
        );
      }
      if (queue.index < queue.count - 1) {
        actionNodes.push(
          ui.iconButton({
            key: "queue-down",
            icon: "arrow-down-to-line",
            size: "small",
            variant: "ghost-muted",
            help: tr("card.moveQueueDown"),
            onPress: view.Handler(() => actions.moveQueuedTask(item.id, 1)),
          }),
        );
      }
    }
    const quick = actions.quickTaskAction(item, "card");
    if (quick) {
      if (quick.key === "run") {
        actionNodes.push(
          ui.button({
            key: "run",
            text: tr("action.run"),
            icon: "arrow-right",
            size: "small",
            variant: "neutral",
            help: tr(quick.helpKey),
            onPress: view.Handler(() => quick.run()),
          }),
        );
      } else {
        actionNodes.push(
          ui.iconButton({
            key: quick.key,
            icon: quick.icon,
            size: "small",
            variant: "ghost-muted",
            help: tr(quick.helpKey),
            onPress: view.Handler(() => quick.run()),
          }),
        );
      }
    }
    if (item.sessionID) {
      actionNodes.push(
        ui.iconButton({
          key: "open",
          icon: "square-arrow-top-right",
          size: "small",
          variant: "ghost-muted",
          help: tr("action.openSession"),
          onPress: view.Handler(() => actions.openSession(item)),
        }),
      );
    }
    if (item.status !== "doing") {
      actionNodes.push(
        ui.iconButton({
          key: "edit",
          icon: "pencil-line",
          size: "small",
          variant: "ghost-muted",
          help: tr("action.editTask"),
          onPress: view.Handler(() => actions.composeEditFrom(opts.surface, item.id)),
        }),
      );
    }
    actionNodes.push(
      ui.iconButton({
        key: "del",
        icon: "trash",
        size: "small",
        variant: "ghost-muted",
        help: item.status === "doing" ? tr("card.deleteRunningHelp") : tr("card.deleteHelp"),
        onPress: view.Handler(() => actions.askDelete(item.id)),
      }),
    );

    children.push(
      ui.row({ key: "footer", w: "full", gap: 2, align: "center" }, [
        ...footerLeft,
        ui.spacer({ key: "sp" }),
        ...actionNodes,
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
    return ui.dragItem({ key: item.id, group: DRAG_GROUP, data: item.id, disabled: !draggable, w: "full" }, [card]);
  }

  function buildColumn(view, opts, column, list, live, filtered) {
    const sorted = list.slice().sort((a, b) => core.compareTasksInColumn(column.id, a, b));
    const cards = [];
    const isDoneColumn = column.id === "done";
    if (isDoneColumn && state.pendingClearDone && sorted.length) {
      cards.push(
        ui.col(
          {
            key: "clear-done-confirm",
            w: "full",
            gap: 8,
            pad: 10,
            radius: 6,
            fill: "bg-base",
            border: "status-danger",
            borderWidth: 0.5,
          },
          [
            ui.text(tr("delete.clearDoneConfirm", { count: sorted.length }), {
              key: "txt",
              ...T_NOTE,
              color: "text-muted",
              wrap: true,
            }),
            ui.row({ key: "actions", w: "full", gap: 6, align: "center", justify: "end" }, [
              ui.button({
                key: "cancel-clear-done",
                text: tr("common.cancel"),
                size: "small",
                variant: "ghost",
                onPress: view.Handler(() => {
                  state.pendingClearDone = false;
                  actions.bump();
                }),
              }),
              ui.button({
                key: "confirm-clear-done",
                text: tr("action.clearDone"),
                size: "small",
                variant: "danger",
                onPress: view.Handler(() => actions.clearDoneTasks(sorted)),
              }),
            ]),
          ],
        ),
      );
    }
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
      const queue = column.id === "queued" ? { index: sorted.indexOf(item), count: sorted.length } : undefined;
      cards.push(buildCard(view, opts, item, live[item.id] ?? null, queue));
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
          isDoneColumn && sorted.length
            ? ui.iconButton({
                key: "clear-done",
                icon: "trash",
                size: "small",
                variant: "ghost-muted",
                help: tr("action.clearDone"),
                onPress: view.Handler(() => {
                  state.pendingDelete = "";
                  state.pendingClearDone = true;
                  actions.bump();
                }),
              })
            : null,
        ]),
        ui.dropZone(
          {
            key: `drop-${column.id}`,
            group: DRAG_GROUP,
            grow: 1,
            minH: 0,
            w: "full",
            onDrop: view.Handler((ev) => actions.dropOnLane(column.id, ev.data)),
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

  function buildBoardScreen(view, opts, tasks, live) {
    const running = tasks.filter((t) => t.status === "doing").length;
    const queued = tasks.filter((t) => t.status === "queued").length;
    const filterProject = state.filterProjectKey ? findProject(state.filterProjectKey) : undefined;
    const filterTask =
      state.filterProjectKey && !filterProject
        ? tasks.find((t) => core.projectKeyOf(taskServer(t), t.projectID) === state.filterProjectKey)
        : undefined;
    const filterLabel = filterProject
      ? filterProject.server === LOCAL_SERVER
        ? filterProject.name
        : `${filterProject.name} · ${serverName(filterProject.server)}`
      : filterTask
        ? taskProjectText(filterTask)
        : state.filterProjectKey
          ? tr("filter.hiddenProject")
          : "";

    let visible = tasks;
    if (state.filterProjectKey) {
      visible = visible.filter((t) => core.projectKeyOf(taskServer(t), t.projectID) === state.filterProjectKey);
    }
    if (state.searchQuery) {
      const q = core.fold(state.searchQuery);
      visible = visible.filter((t) =>
        core.fold(
          `${t.title} ${t.prompt} ${t.projectName} ${serverName(taskServer(t))} ${t.model.name} ${t.model.providerName}`,
        ).includes(q),
      );
    }
    const filtered = !!state.searchQuery || !!state.filterProjectKey;

    const byLane = { todo: [], queued: [], doing: [], done: [] };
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

  return { buildBoardScreen };
}

module.exports = { createBoardUi };
