function createHttp(Server) {
  const encode = (value) => Server.EncodeUri(String(value));
  const request = (method, url, body, serverKey) => Server.RequestAsync(method, url, body, { server: serverKey });

  return {
    encode,
    request,
    get: (url, serverKey) => request("GET", url, undefined, serverKey),
    post: (url, body, serverKey) => request("POST", url, body, serverKey),
    sessionPath: (sessionID, suffix = "") => `/api/session/${encode(sessionID)}${suffix}`,
    locationUrl: (directory) => `/api/location?location%5Bdirectory%5D=${encode(directory)}`,
    modelListUrl: (directory) =>
      directory === undefined ? "/api/model" : `/api/model?location%5Bdirectory%5D=${encode(directory)}`,
    modelDefaultUrl: (directory) =>
      directory === undefined ? "/api/model/default" : `/api/model/default?location%5Bdirectory%5D=${encode(directory)}`,
  };
}

module.exports = { createHttp };
