const { LOCAL_SERVER } = require("./schema.js");

const models = (() => {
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
      // Host catalog names win; the server API name is only a fallback.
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

  function pickModelKey(project, state, preferredKey, prefs) {
    const has = (key) => !!key && state.models.some((m) => m.key === key);
    if (has(preferredKey)) return preferredKey;
    const savedByProject = prefs?.lastModelByProject ?? {};
    const saved = savedByProject[project.key] ?? "";
    // Legacy key from when prefs were stored by project.id (local only) — kept to read existing user data.
    const legacy = project.server === LOCAL_SERVER ? savedByProject[project.id] ?? "" : "";
    const last = saved || legacy;
    if (has(last)) return last;
    if (has(state.defaultKey)) return state.defaultKey;
    return state.models[0]?.key ?? "";
  }

  // Passed-in value (even "") wins over saved prefs; undefined falls through to saved prefs, then model defaultVariant.
  function pickVariantFor(model, preferred, lastVariantByModel = {}) {
    if (!model) return "";
    const valid = (v) => v === "" || model.variants.some((x) => x.id === v);
    if (preferred !== undefined && valid(preferred)) return preferred;
    if (Object.prototype.hasOwnProperty.call(lastVariantByModel, model.key)) {
      const saved = lastVariantByModel[model.key] ?? "";
      if (valid(saved)) return saved;
    }
    return model.defaultVariant || "";
  }

  return {
    modelKeyOf,
    projectKeyOf,
    modelCacheKey,
    variantLabel,
    snapshotModel,
    normalizeModels,
    pickModelKey,
    pickVariantFor,
  };
})();

module.exports = models;
