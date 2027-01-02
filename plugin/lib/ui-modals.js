const { SETTINGS, sanitizeSettingValue, settingOptionLabel } = require("./settings.js");
const { LOCAL_SERVER } = require("./schema.js");
const { modelCacheKey } = require("./models.js");

function createModalsUi({ ui, tr, I18n, kit, core, task, state, actions, catalog, prefs }) {
  const {
    T_LINE_MED,
    T_NOTE,
    T_NOTE_MED,
    T_BODY,
    hairline,
    letterTile,
    glyphTile,
    serverStateLabel,
  } = kit;
  const {
    catalogState,
    serverByKey,
    serverName,
    findProject,
    anyProjectsLoading,
    projectErrorSummary,
    compareProjectsByUpdated,
  } = catalog;

  function optionRow(view, key, title, subtitle, selected, onPress, leading) {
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

  function pickerMessage(icon, text, action) {
    return ui.col({ key: "picker-msg", w: "full", align: "center", gap: 8, py: 28, px: 16 }, [
      ui.icon(icon, { key: "ic", size: 20, color: "icon-weaker" }),
      ui.text(text, { key: "t", ...T_BODY, color: "text-muted", textAlign: "center", maxLines: 3 }),
      action ?? null,
    ]);
  }

  function buildAddProjectRow(view) {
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
        onPress: view.Handler(() => actions.openServerPicker("add")),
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

  function projectOptionRow(view, p, selected, onPress) {
    const remote = p.server !== LOCAL_SERVER;
    const badgeName = serverName(p.server);
    return ui.option(
      {
        key: `project-${actions.encode(p.server)}-${p.id}`,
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

  function serverOptionRow(view, server, onPress) {
    const stateText = serverStateLabel(server.state, server.health);
    const errText = !stateText && catalogState.projectsByServer[server.key]?.error ? tr("error.projects.loadShort") : "";
    return ui.row(
      {
        key: `server-${actions.encode(server.key)}`,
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

  function modalFrame(view, spec) {
    const head = [];
    if (spec.onBack) {
      head.push(
        ui.iconButton({
          key: "modal-back",
          icon: "arrow-left",
          size: "normal",
          variant: "ghost-muted",
          help: tr("common.back"),
          onPress: view.Handler(() => spec.onBack()),
        }),
      );
    }
    // hideClose: this overlay manages closing itself.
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
        onPress: view.Handler(() => actions.closeModal()),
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

  function buildProjectModal(view, maxH) {
    const q = core.fold(state.projectQuery);
    const scope = state.projectServerScope;
    const scopeServer = scope ? serverByKey(scope) : undefined;
    const all = scope ? catalogState.projects.filter((p) => p.server === scope) : catalogState.projects;
    const filtered = q
      ? all.filter((p) => {
          const s = serverByKey(p.server);
          return core.fold(`${p.name} ${p.path} ${s ? `${s.name} ${s.label}` : ""}`).includes(q);
        })
      : all;
    const selectedKey = state.pickerFor === "filter" ? state.filterProjectKey : state.form.projectKey;

    const rows = [];
    let projectRows = 0;
    const pushProject = (p) => {
      rows.push(projectOptionRow(view, p, p.key === selectedKey, () => actions.chooseProject(p.key)));
      projectRows++;
    };

    if (scope) {
      const stateText = scopeServer ? serverStateLabel(scopeServer.state, scopeServer.health) : "";
      const errText =
        !stateText && scopeServer && catalogState.projectsByServer[scopeServer.key]?.error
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
              state.projectServerScope = "";
              actions.bump();
            }),
          }),
        ]),
      );
    }

    if (state.pickerFor === "filter") {
      rows.push(
        optionRow(
          view,
          "project-all",
          tr("filter.allProjects"),
          tr("filter.allProjectsDesc"),
          state.filterProjectKey === "",
          () => actions.chooseProject(""),
          glyphTile("folder", 24),
        ),
      );
    }

    for (const p of filtered.slice().sort(compareProjectsByUpdated)) pushProject(p);
    if (!q) {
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
            onPress: view.Handler(() => actions.openServerPicker("browse")),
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
        onPress: view.Handler(() => task.spawn(() => actions.refreshCatalog(false))),
      });
      if (q) {
        rows.push(pickerMessage("magnifying-glass", tr("project.noMatch")));
      } else if (scope) {
        const st = catalogState.projectsByServer[scope];
        if (!scopeServer) {
          rows.push(pickerMessage("server", tr("project.serverGone")));
        } else if (scopeServer.state !== "ready") {
          rows.push(
            pickerMessage(
              "server",
              tr("projects.notReady", {
                server: scopeServer.name,
                state: serverStateLabel(scopeServer.state, scopeServer.health),
              }),
              retryAll,
            ),
          );
        } else if (st?.loading && !st.loaded) {
          rows.push(pickerMessage("folder", tr("project.loading")));
        } else if (st?.error) {
          rows.push(pickerMessage("circle-exclamation", st.error, retryAll));
        } else {
          rows.push(pickerMessage("folder", tr("project.emptyServer")));
        }
      } else if (anyProjectsLoading() && !catalogState.projects.length) {
        rows.push(pickerMessage("folder", tr("project.loading")));
      } else if (projectErrorSummary() && !catalogState.projects.length) {
        rows.push(pickerMessage("circle-exclamation", projectErrorSummary(), retryAll));
      } else if (!catalogState.projects.length) {
        rows.push(pickerMessage("folder", tr("project.empty")));
      }
    }

    const body = ui.col({ key: "project-dialog", w: "full", grow: 1, minH: 0, gap: 10 }, [
      ui.field({
        key: "project-search",
        editor: state.editors.projectSearch,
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
    const hint =
      state.pickerFor === "filter"
        ? tr("count.projects", { count: all.length })
        : tr("count.projectsFiltered", { shown: filtered.length, total: all.length });
    return modalFrame(view, {
      key: "project-modal",
      title: state.pickerFor === "filter" ? tr("project.filterTitle") : tr("project.pickTitle"),
      hint,
      width: 620,
      height: Math.min(560, maxH),
      maxH,
      children: [body],
    });
  }

  function buildServerModal(view, maxH) {
    const q = core.fold(state.serverQuery);
    const servers = catalogState.servers.filter((s) => {
      if (!q) return true;
      const extra = s.isLocal ? tr("server.localSearchExtra") : "";
      return core.fold(`${s.name} ${s.label} ${extra}`).includes(q);
    });
    const rows = [];
    for (const s of servers) rows.push(serverOptionRow(view, s, () => actions.chooseServer(s.key)));
    if (!rows.length) {
      rows.push(pickerMessage("server", q ? tr("server.noMatch") : tr("server.empty")));
    }
    const body = ui.col({ key: "server-dialog", w: "full", gap: 10 }, [
      ui.field({
        key: "server-search",
        editor: state.editors.serverSearch,
        placeholder: tr("server.searchPlaceholder"),
        icon: "magnifying-glass",
        size: "large",
        clearable: true,
        w: "full",
      }),
      ui.text(state.serverPickerMode === "add" ? tr("server.pickForAdd") : tr("project.otherDesc"), {
        key: "hint",
        ...T_NOTE,
        color: "text-faint",
        px: 2,
      }),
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
        state.modal = "project";
        actions.bump();
      },
      children: [body],
    });
  }

  function buildModelModal(view, maxH) {
    const project = findProject(state.form.projectKey);
    const modelState = project ? catalogState.modelsByKey[modelCacheKey(project.server, project.path)] : undefined;
    const all = modelState?.models ?? [];
    const q = core.fold(state.modelQuery);
    const filtered = q ? all.filter((m) => core.fold(`${m.name} ${m.providerName} ${m.modelID}`).includes(q)) : all;

    const entries = [];
    if (modelState?.loaded && filtered.length) {
      const groups = {};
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

    let listArea;
    if (!project) {
      listArea = pickerMessage("folder", tr("model.noProject"));
    } else if (modelState?.loading && !modelState.loaded) {
      listArea = pickerMessage("models", tr("model.loading"));
    } else if (!modelState?.loaded) {
      listArea = pickerMessage(
        "circle-exclamation",
        modelState?.error || tr("model.loadError"),
        ui.button({
          key: "retry-models",
          text: tr("common.retry"),
          size: "small",
          variant: "neutral",
          onPress: view.Handler(() => actions.retryModels(project)),
        }),
      );
    } else if (!filtered.length) {
      listArea = pickerMessage(
        "magnifying-glass",
        all.length ? tr("model.noMatch") : tr("error.models.none"),
      );
    } else {
      // The model list can be very long: use the host virtualList, building only visible rows.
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
            version: `${state.modelQuery}|${state.form.modelKey}|${I18n.Locale().id}|${state.changedVersion}`,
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
                m.key === state.form.modelKey,
                () => actions.chooseModel(m.key),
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
        editor: state.editors.modelSearch,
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

  function buildSettingsModal(view, maxH) {
    const currentPrefs = prefs.getPrefs();
    const settingBlock = (setting, control) => {
      const nodes = [
        ui.col({ key: setting.blockKey, w: "full", gap: 8, px: 12, py: 10 }, [
          ui.row({ key: "head", w: "full", align: "center", gap: 6 }, [
            ui.icon(setting.icon, { key: "ic", size: 16, color: "icon-weak", shrink: false }),
            ui.text(tr(setting.labelKey), { key: "label", ...T_LINE_MED, color: "text-chrome", noWrap: true }),
          ]),
          ui.text(tr(setting.hintKey), { key: "hint", ...T_NOTE, color: "text-faint", wrap: true }),
          control,
        ]),
      ];
      if (setting.dividerKey) nodes.push(hairline(setting.dividerKey));
      return nodes;
    };
    const children = [];
    for (const setting of SETTINGS) {
      const items = setting.options.map((n) => ({ id: String(n), label: settingOptionLabel(setting, n, tr) }));
      children.push(
        ...settingBlock(
          setting,
          ui.segmented({
            key: setting.controlKey,
            w: "full",
            items,
            value: String(currentPrefs[setting.key]),
            showLabels: true,
            onChange: view.Handler((ev) => {
              const value = Number(ev.value);
              actions.updatePrefs({ [setting.key]: sanitizeSettingValue(setting, value) });
              actions.bump();
            }),
          }),
        ),
      );
    }
    const body = ui.col(
      {
        key: "settings-body",
        w: "full",
        gap: 0,
        radius: 8,
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 0.5,
        clip: 8,
      },
      children,
    );
    return modalFrame(view, {
      key: "settings-modal",
      title: tr("settings.title"),
      width: 460,
      maxH,
      children: [body],
    });
  }

  function buildModalOverlay(view) {
    if (!state.modal) return null;
    const maxH = 560;
    let card;
    if (state.modal === "project") card = buildProjectModal(view, maxH);
    else if (state.modal === "server") card = buildServerModal(view, maxH);
    else if (state.modal === "settings") card = buildSettingsModal(view, maxH);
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

  return { buildModalOverlay };
}

module.exports = { createModalsUi };
