function createSessionApi(http) {
  return {
    createSession(serverKey, spec) {
      return http.post(
        "/api/session",
        {
          title: spec.title,
          model: spec.model,
          location: { directory: spec.directory },
        },
        serverKey,
      );
    },
    sendPrompt(serverKey, sessionID, text) {
      return http.post(http.sessionPath(sessionID, "/prompt"), { text, delivery: "queue" }, serverKey);
    },
    interruptSession(serverKey, sessionID) {
      return http.post(http.sessionPath(sessionID, "/interrupt"), undefined, serverKey);
    },
    readSession(serverKey, sessionID) {
      return http.get(http.sessionPath(sessionID), serverKey);
    },
  };
}

module.exports = { createSessionApi };
