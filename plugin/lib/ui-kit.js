const { initialOf } = require("./text.js");
const { variantLabel } = require("./models.js");
const { serverStateLabel } = require("./format.js");
const { LOCAL_SERVER } = require("./schema.js");

function createUiKit({ ui, tr, taskServer, serverName }) {
  const T_TITLE = { size: 15, weight: "medium", lineHeight: 20, tracking: -0.13 };
  const T_HEADING = { size: 13, weight: "medium", lineHeight: 16, tracking: -0.04 };
  const T_BODY = { size: 13, weight: "regular", lineHeight: 20, tracking: -0.04 };
  const T_LINE = { size: 13, weight: "regular", lineHeight: 16, tracking: -0.04 };
  const T_LINE_MED = { size: 13, weight: "medium", lineHeight: 16, tracking: -0.04 };
  const T_NOTE = { size: 12, weight: "regular", lineHeight: 16 };
  const T_NOTE_MED = { size: 12, weight: "medium", lineHeight: 16 };
  const T_CARD_TITLE = { size: 13, weight: "medium", lineHeight: 18, tracking: -0.04 };
  const T_CARD_BODY = { size: 13, weight: "regular", lineHeight: 18, tracking: -0.04 };

  function hairline(key, fill = "border-base") {
    return ui.divider({ key, w: "full", color: fill, shrink: false });
  }

  function statusDot(fill, size = 6) {
    return ui.box({ key: "dot", w: size, h: size, radius: size / 2, fill, shrink: false });
  }

  const AVATAR_FILLS = [
    "avatar-orange",
    "avatar-yellow",
    "avatar-cyan",
    "avatar-green",
    "avatar-red",
    "avatar-pink",
    "avatar-blue",
    "avatar-purple",
  ];

  function letterTile(seed, size) {
    let hash = 0;
    for (const ch of seed || "") hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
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

  function glyphTile(icon, size) {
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

  function taskModelBadge(item) {
    const variant = item.model.variant;
    if (!variant) return item.model.name;
    return `${item.model.name} · ${item.model.variantName || variantLabel(variant)}`;
  }

  function taskProjectText(item) {
    const serverKey = taskServer(item);
    if (serverKey === LOCAL_SERVER) return item.projectName;
    return `${item.projectName} · ${serverName(serverKey)}`;
  }

  function taskMetaText(item) {
    return `${taskProjectText(item)} · ${taskModelBadge(item)}`;
  }

  function liveInfo(item, session) {
    if (item.status === "doing") {
      let label = tr("status.running");
      let tone = "text-muted";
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

  function columnDefs(t) {
    return [
      { id: "todo", title: t("column.todo"), dot: "icon-weaker", emptyIcon: "task", emptyText: t("column.todo.empty") },
      { id: "queued", title: t("column.queued"), dot: "status-info", emptyIcon: "clock", emptyText: t("column.queued.empty") },
      { id: "doing", title: t("column.doing"), dot: "status-warning", emptyIcon: "status-active", emptyText: t("column.doing.empty") },
      { id: "done", title: t("column.done"), dot: "status-success", emptyIcon: "circle-check", emptyText: t("column.done.empty") },
    ];
  }

  function closeBoardButton(view, closeBoard) {
    return ui.iconButton({
      key: "board-close",
      icon: "xmark-small",
      size: "normal",
      variant: "ghost-muted",
      help: tr("common.close"),
      onPress: view.Handler(() => closeBoard()),
    });
  }

  function serverState(stateName, health) {
    return serverStateLabel(stateName, health, tr);
  }

  return {
    T_TITLE,
    T_HEADING,
    T_BODY,
    T_LINE,
    T_LINE_MED,
    T_NOTE,
    T_NOTE_MED,
    T_CARD_TITLE,
    T_CARD_BODY,
    hairline,
    statusDot,
    letterTile,
    glyphTile,
    taskModelBadge,
    taskProjectText,
    taskMetaText,
    liveInfo,
    columnDefs,
    closeBoardButton,
    variantLabel,
    serverStateLabel: serverState,
  };
}

module.exports = { createUiKit };
