const { LOCAL_SERVER } = require("./schema.js");
const { SETTINGS, sanitizeSettingValue } = require("./settings.js");

const DEFAULT_PREFS = {
  lastProjectID: "",
  lastProjectServer: LOCAL_SERVER,
  lastModelByProject: {},
  lastVariantByModel: {},
  autoRetryLimit: 0,
  timeoutMinutes: 0,
};

function normalizePrefs(raw) {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_PREFS, lastModelByProject: {}, lastVariantByModel: {} };
  }
  const prefs = {
    lastProjectID: typeof raw.lastProjectID === "string" ? raw.lastProjectID : "",
    lastProjectServer:
      typeof raw.lastProjectServer === "string" && raw.lastProjectServer ? raw.lastProjectServer : LOCAL_SERVER,
    lastModelByProject: raw.lastModelByProject && typeof raw.lastModelByProject === "object" ? raw.lastModelByProject : {},
    lastVariantByModel: raw.lastVariantByModel && typeof raw.lastVariantByModel === "object" ? raw.lastVariantByModel : {},
  };
  for (const setting of SETTINGS) prefs[setting.key] = sanitizeSettingValue(setting, raw[setting.key]);
  return prefs;
}

function applyPrefsPatch(current, patch) {
  return { ...current, ...patch };
}

function prefsWithSavedSelection(current, project, modelKey, variant) {
  return {
    ...current,
    lastProjectID: project.id,
    lastProjectServer: project.server,
    lastModelByProject: { ...current.lastModelByProject, [project.key]: modelKey },
    lastVariantByModel: { ...current.lastVariantByModel, [modelKey]: variant || "" },
  };
}

module.exports = { DEFAULT_PREFS, normalizePrefs, applyPrefsPatch, prefsWithSavedSelection };
