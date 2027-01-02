const AUTO_RETRY_OPTIONS = [0, 1, 2, 3];
const TIMEOUT_OPTIONS_MIN = [0, 5, 15, 30, 60];

const SETTINGS = [
  {
    key: "autoRetryLimit",
    blockKey: "settings-retry-block",
    controlKey: "settings-retry",
    icon: "refresh",
    labelKey: "settings.retryLabel",
    hintKey: "settings.retryHint",
    options: AUTO_RETRY_OPTIONS,
    offKey: "settings.retryOff",
    unitKey: "",
    dividerKey: "settings-div",
  },
  {
    key: "timeoutMinutes",
    blockKey: "settings-timeout-block",
    controlKey: "settings-timeout",
    icon: "clock",
    labelKey: "settings.timeoutLabel",
    hintKey: "settings.timeoutHint",
    options: TIMEOUT_OPTIONS_MIN,
    offKey: "settings.timeoutOff",
    unitKey: "settings.timeoutMinutes",
    dividerKey: "",
  },
];

function sanitizeSettingValue(setting, value) {
  return typeof value === "number" && setting.options.includes(value) ? value : 0;
}

function settingOptionLabel(setting, value, tr) {
  if (value === 0) return tr(setting.offKey);
  if (setting.unitKey) return tr(setting.unitKey, { count: value });
  return String(value);
}

module.exports = { AUTO_RETRY_OPTIONS, TIMEOUT_OPTIONS_MIN, SETTINGS, sanitizeSettingValue, settingOptionLabel };
