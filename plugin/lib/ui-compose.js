const { DEFAULT_VARIANT_ID, LOCAL_SERVER } = require("./schema.js");
const { modelCacheKey } = require("./models.js");

function createComposeUi({ ui, tr, task, kit, state, actions, catalog }) {
  const {
    T_TITLE,
    T_HEADING,
    T_BODY,
    T_LINE,
    T_LINE_MED,
    T_NOTE,
    T_NOTE_MED,
    hairline,
    closeBoardButton,
    variantLabel,
  } = kit;
  const { findProject, serverName, anyProjectsLoading, projectErrorSummary, catalogState } = catalog;

  function composeOptionRow(view, spec) {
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

  function buildComposeScreen(view) {
    const form = state.form;
    const project = findProject(form.projectKey);
    const stateModels = project ? catalogState.modelsByKey[modelCacheKey(project.server, project.path)] : undefined;
    const model = stateModels?.models.find((m) => m.key === form.modelKey);
    const editing = form.mode === "edit";

    const projectValue = project
      ? project.name
      : anyProjectsLoading() && !catalogState.projects.length
        ? tr("compose.projectLoading")
        : tr("compose.projectPlaceholder");
    const projectDesc = project
      ? project.server === LOCAL_SERVER
        ? project.path
        : `${serverName(project.server)} · ${project.path}`
      : projectErrorSummary() || tr("compose.projectDesc");

    let modelValue;
    let modelDesc;
    if (!project) {
      modelValue = tr("compose.modelNoProject");
      modelDesc = tr("compose.modelNoProjectDesc");
    } else if (stateModels?.loading && !stateModels.loaded) {
      modelValue = tr("model.loading");
      modelDesc = tr("compose.modelLoadingDesc");
    } else if (model) {
      modelValue = model.name;
      modelDesc = `${model.providerName} · ${model.modelID}`;
    } else if (stateModels?.error) {
      modelValue = tr("compose.modelNone");
      modelDesc = stateModels.error;
    } else {
      modelValue = tr("model.title");
      modelDesc = tr("compose.modelSelectDesc");
    }

    const variants = model?.variants ?? [];
    const effortValue =
      form.variant === "" || !variants.some((v) => v.id === form.variant) ? DEFAULT_VARIANT_ID : form.variant;
    const effortItems = [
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
        onPress: view.Handler(() => actions.closeCompose()),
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
      closeBoardButton(view, actions.closeBoard),
    ]);

    const rows = [];

    rows.push(
      ui.col({ key: "prompt-wrap", w: "full", gap: 8 }, [
        ui.row({ key: "label-row", w: "full", align: "center", gap: 8 }, [
          ui.text(tr("compose.promptLabel"), { key: "label", ...T_HEADING, color: "text-chrome", noWrap: true }),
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
          editor: state.editors.prompt,
          w: "full",
          multiline: true,
          minH: 160,
          maxH: 300,
          placeholder: tr("compose.promptPlaceholder"),
          onSubmit: view.Handler(() => task.spawn(() => actions.saveForm(false))),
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
          editor: state.editors.title,
          w: "full",
          placeholder: tr("compose.titlePlaceholder"),
          clearable: true,
        }),
      ]),
    );

    const optionsCard = [
      composeOptionRow(view, {
        key: "project-trigger",
        icon: "folder",
        label: tr("compose.projectLabel"),
        value: projectValue,
        description: projectDesc,
        onPress: () => actions.openProjectPicker("form"),
      }),
      hairline("opt-div-1"),
      composeOptionRow(view, {
        key: "model-trigger",
        icon: "models",
        label: tr("compose.modelLabel"),
        value: modelValue,
        description: modelDesc,
        onPress: () => actions.openModelPicker(),
        disabled: !project,
      }),
    ];

    if (model && variants.length) {
      optionsCard.push(hairline("opt-div-2"));
      optionsCard.push(
        ui.col({ key: "effort-block", w: "full", gap: 8, px: 12, py: 10 }, [
          ui.row({ key: "effort-head", w: "full", align: "center", gap: 6 }, [
            ui.icon("brain", { key: "ic", size: 16, color: "icon-weak", shrink: false }),
            ui.text(tr("compose.effortLabel"), { key: "label", ...T_NOTE, color: "text-muted", noWrap: true }),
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
              actions.chooseVariant(next === DEFAULT_VARIANT_ID ? "" : next);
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
        onPress: view.Handler(() => actions.closeCompose()),
      }),
      ui.button({
        key: "save",
        text: editing ? tr("common.save") : tr("action.newTask"),
        variant: "neutral",
        size: "normal",
        disabled: form.saving,
        onPress: view.Handler(() => task.spawn(() => actions.saveForm(false))),
      }),
      ui.button({
        key: "save-run",
        text: editing ? tr("compose.saveAndRun") : tr("compose.createAndRun"),
        icon: "arrow-right",
        variant: "contrast",
        size: "normal",
        loading: form.saving,
        onPress: view.Handler(() => task.spawn(() => actions.saveForm(true))),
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

  return { buildComposeScreen };
}

module.exports = { createComposeUi };
