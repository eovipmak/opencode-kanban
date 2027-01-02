const { HOME_ROW_LIMIT } = require("./schema.js");

function createHomeUi({ ui, tr, I18n, kit, core, task, state, actions }) {
  const { T_HEADING, T_BODY, T_LINE_MED, T_NOTE, T_NOTE_MED, hairline, statusDot, taskMetaText, liveInfo } = kit;

  function buildHomeHeader(view, opts, summary, running, queued) {
    const collapsed = state.homeCollapsed;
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
          state.homeCollapsed = !state.homeCollapsed;
          actions.bump();
        }),
      }),
      ui.iconButton({
        key: "refresh",
        icon: "refresh",
        size: "small",
        variant: "ghost-muted",
        help: tr("action.reload"),
        onPress: view.Handler(() => task.spawn(() => actions.refreshCatalog(true))),
      }),
      ui.button({
        key: "new",
        text: tr("action.newTask"),
        icon: "plus",
        size: "small",
        variant: "neutral",
        onPress: view.Handler(() => actions.composeNewFrom("home", opts.directory, opts.server)),
      }),
    ]);
  }

  function buildHomeRow(view, item, session) {
    const meta = taskMetaText(item);
    const hasSession = !!item.sessionID;
    const onPress = hasSession ? () => actions.openSession(item) : () => actions.composeEditFrom("home", item.id);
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

    const quick = actions.quickTaskAction(item, "home");
    const quickActions = quick
      ? [
          ui.iconButton({
            key: quick.key,
            icon: quick.icon,
            size: "small",
            variant: "ghost-muted",
            help: tr(quick.helpKey),
            onPress: view.Handler(() => quick.run()),
          }),
        ]
      : [];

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
        ...quickActions,
      ],
    );
  }

  function buildHomeBoard(view, tasks, live) {
    const sorted = core.homeTaskOrder(tasks);
    const shown = sorted.slice(0, HOME_ROW_LIMIT);
    const children = [];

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
          onPress: view.Handler(() => actions.openBoard()),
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

  function buildHomeSurface(view, opts, tasks, live) {
    const summary = tr("count.tasks", { count: tasks.length });
    const running = tasks.filter((t) => t.status === "doing").length;
    const queued = tasks.filter((t) => t.status === "queued").length;
    const header = buildHomeHeader(view, opts, summary, running, queued);
    if (state.homeCollapsed) return header;
    return ui.col({ key: "home-kanban", w: "full", gap: 8 }, [header, buildHomeBoard(view, tasks, live)]);
  }

  return { buildHomeSurface };
}

module.exports = { createHomeUi };
