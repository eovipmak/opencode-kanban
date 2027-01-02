function createCatalogApi(http) {
  return {
    fetchProjects(serverKey) {
      return http.get("/api/project", serverKey);
    },
    registerLocation(serverKey, directory) {
      return http.get(http.locationUrl(directory), serverKey);
    },
    fetchModels(serverKey, directory) {
      return http.get(http.modelListUrl(directory), serverKey);
    },
    fetchDefaultModel(serverKey, directory) {
      return http.get(http.modelDefaultUrl(directory), serverKey);
    },
    fetchAllModels(serverKey) {
      return http.get(http.modelListUrl(undefined), serverKey);
    },
    fetchGlobalDefaultModel(serverKey) {
      return http.get(http.modelDefaultUrl(undefined), serverKey);
    },
  };
}

module.exports = { createCatalogApi };
