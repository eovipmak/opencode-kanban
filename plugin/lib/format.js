function errorText(res) {
  if (res.error) return res.error;
  const raw = (res.text ?? "").trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const detail = parsed?.error ?? parsed?.message ?? parsed?.data?.message;
      if (detail) return typeof detail === "string" ? detail : JSON.stringify(detail);
      if (parsed?.data?.error) return String(parsed.data.error);
    } catch {
      // Non-JSON body: fall through and use the raw text.
    }
    return raw.length > 240 ? `${raw.slice(0, 237)}...` : raw;
  }
  return `HTTP ${res.status}`;
}

function serverStateLabel(state, health, t) {
  if (state === "starting") return t("server.state.starting");
  if (state === "auth") return t("server.state.auth");
  if (state === "incompatible") return t("server.state.incompatible");
  if (state === "failed") return t("server.state.failed");
  if (state !== "ready") return t("server.state.stopped");
  if (health?.incompatible) return t("server.state.incompatible");
  if (health?.checking) return t("server.state.checking");
  if (health && !health.healthy) return t("server.state.unhealthy");
  return "";
}

module.exports = { errorText, serverStateLabel };
