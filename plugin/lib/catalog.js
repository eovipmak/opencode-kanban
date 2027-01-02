const { createCatalogApi } = require("./catalog-api.js");
const { errorText } = require("./format.js");
const { LOCAL_SERVER } = require("./schema.js");
const { leafName, samePath } = require("./paths.js");
const { modelKeyOf, projectKeyOf, modelCacheKey, normalizeModels } = require("./models.js");

function createCatalog({ http, Servers, Models, tr, bump, onServerRemoved }) {
  const api = createCatalogApi(http);

  const catalog = {
    servers: [],
    serversSig: "",
    projects: [],
    projectsByServer: {},
    orphans: {},
    modelsByKey: {},
  };
  const projectsPromises = {};
  const modelsPromises = {};
  const modelLoadGeneration = {};
  const projectLoadGeneration = {};

  function readServers() {
    let raw = [];
    try {
      raw = Servers.List() ?? [];
    } catch (err) {
      console.warn("[kanban] failed to read server list", err);
    }
    const out = [];
    const seen = new Set();
    const localName = tr("server.local");
    for (const s of raw) {
      if (!s || typeof s.key !== "string" || !s.key || seen.has(s.key)) continue;
      seen.add(s.key);
      let health;
      try {
        health = Servers.Health(s.key) ?? undefined;
      } catch (err) {
        console.warn("[kanban] failed to read server health", s.key, err);
        health = undefined;
      }
      out.push({
        key: s.key,
        name: (s.name && s.name.trim()) || (s.key === LOCAL_SERVER ? localName : s.key),
        label: s.label ?? "",
        state: s.state ?? "ready",
        health,
        isLocal: !!s.isLocal || s.key === LOCAL_SERVER,
        current: !!s.current,
      });
    }
    if (!out.some((s) => s.isLocal)) {
      let health;
      try {
        health = Servers.Health(LOCAL_SERVER) ?? undefined;
      } catch (err) {
        console.warn("[kanban] failed to read local server health", err);
        health = undefined;
      }
      out.unshift({
        key: LOCAL_SERVER,
        name: localName,
        label: "",
        state: "ready",
        health,
        isLocal: true,
        current: true,
      });
    }
    out.sort((a, b) => (a.isLocal ? 0 : 1) - (b.isLocal ? 0 : 1));
    return out;
  }

  function serversSignature(list) {
    return list
      .map((s) => {
        const h = s.health;
        const hs = h ? `${h.healthy ? 1 : 0}${h.incompatible ? "i" : ""}${h.checking ? "c" : ""}` : "-";
        return `${s.key}|${s.name}|${s.label}|${s.state}|${hs}|${s.isLocal ? 1 : 0}|${s.current ? 1 : 0}`;
      })
      .join("~");
  }

  function rebuildProjects() {
    const list = [];
    const seen = new Set();
    for (const server of catalog.servers) {
      const st = catalog.projectsByServer[server.key];
      for (const p of st ? st.projects : []) {
        if (seen.has(p.key)) continue;
        seen.add(p.key);
        list.push(p);
      }
    }
    catalog.projects = list;
  }

  function syncServers() {
    const prev = new Map(catalog.servers.map((s) => [s.key, s.state]));
    const next = readServers();
    const sig = serversSignature(next);
    if (sig === catalog.serversSig) return false;
    for (const s of next) {
      const st = catalog.projectsByServer[s.key];
      if (st && s.state === "ready" && prev.get(s.key) !== "ready") st.loaded = false;
    }
    catalog.servers = next;
    catalog.serversSig = sig;
    const alive = new Set(next.map((s) => s.key));
    for (const key of Object.keys(catalog.projectsByServer)) {
      if (!alive.has(key)) {
        delete catalog.projectsByServer[key];
        if (onServerRemoved) onServerRemoved(key);
      }
    }
    rebuildProjects();
    return true;
  }

  function serverByKey(key) {
    return catalog.servers.find((s) => s.key === key);
  }

  function serverName(key) {
    const server = serverByKey(key);
    if (server) return server.name;
    if (key === LOCAL_SERVER) return tr("server.local");
    return key.replace(/^ssh:/, "");
  }

  function findProject(key) {
    if (!key) return undefined;
    return catalog.projects.find((p) => p.key === key) ?? catalog.orphans[key];
  }

  // Legacy tasks lack server: infer from a project with matching ID + path, defaulting to "local".
  function taskServer(item) {
    if (item.server) return item.server;
    const match = catalog.projects.find((p) => p.id === item.projectID && samePath(p.path, item.directory));
    return match ? match.server : LOCAL_SERVER;
  }

  function anyProjectsLoading() {
    return Object.values(catalog.projectsByServer).some((s) => s.loading);
  }

  function projectErrorSummary() {
    for (const s of catalog.servers) {
      const st = catalog.projectsByServer[s.key];
      if (st && st.error) return st.error;
    }
    return "";
  }

  function compareProjectsByUpdated(a, b) {
    const diff = (b.updatedAt || 0) - (a.updatedAt || 0);
    if (diff !== 0) return diff;
    const byName = a.name.localeCompare(b.name);
    if (byName !== 0) return byName;
    return a.key.localeCompare(b.key);
  }

  function projectFetchError(serverKey, detail) {
    const server = serverByKey(serverKey);
    if (!server || server.isLocal) return tr("error.projects.load", { detail });
    return tr("error.projects.loadFrom", { server: server.name, detail });
  }

  // force=false reuses cache/in-flight request; force=true refetches and uses generations to drop stale responses.
  function fetchServerProjects(serverKey, force = true) {
    const existing = catalog.projectsByServer[serverKey] ?? {
      loading: false,
      loaded: false,
      error: "",
      projects: [],
    };
    if (!force) {
      if (existing.loaded && !existing.error) return Promise.resolve(existing);
      const inflight = projectsPromises[serverKey];
      if (inflight) return inflight;
    }
    const generation = (projectLoadGeneration[serverKey] ?? 0) + 1;
    projectLoadGeneration[serverKey] = generation;
    const state = { ...existing, loading: true, error: "" };
    catalog.projectsByServer[serverKey] = state;
    bump();
    const run = (async () => {
      try {
        const res = await api.fetchProjects(serverKey);
        if (!res.ok || !Array.isArray(res.json)) {
          state.error = projectFetchError(serverKey, errorText(res));
        } else {
          const items = [];
          for (const p of res.json) {
            if (!p || typeof p.id !== "string" || !p.id || typeof p.canonical !== "string" || !p.canonical) continue;
            const leaf = leafName(p.canonical);
            const name = (p.name && p.name.trim()) || leaf || p.canonical;
            items.push({
              server: serverKey,
              key: projectKeyOf(serverKey, p.id),
              id: p.id,
              name,
              path: p.canonical,
              updatedAt: p.time?.active ?? p.time?.updated ?? 0,
            });
          }
          state.projects = items;
          state.loaded = true;
          state.error = "";
        }
      } catch (err) {
        state.error = projectFetchError(serverKey, String(err));
      }
      state.loading = false;
      if (projectLoadGeneration[serverKey] === generation) {
        rebuildProjects();
        bump();
      }
      return state;
    })();
    projectsPromises[serverKey] = run;
    void run.finally(() => {
      if (projectsPromises[serverKey] === run) delete projectsPromises[serverKey];
    });
    return run;
  }

  async function fetchProjects(force = true) {
    syncServers();
    const ready = catalog.servers.filter((s) => s.state === "ready");
    const work = [];
    for (const s of ready) {
      const existing = catalog.projectsByServer[s.key];
      if (!force && existing && existing.loaded && !existing.error) continue;
      work.push(fetchServerProjects(s.key, force));
    }
    if (work.length) await Promise.all(work);
    else bump();
    rebuildProjects();
    return catalog.projects;
  }

  function loadModelsFor(project, force = false) {
    const dir = project.path;
    const cacheKey = modelCacheKey(project.server, dir);
    const existing = catalog.modelsByKey[cacheKey];
    if (!force) {
      if (existing && existing.loaded) return Promise.resolve(existing);
      const inflight = modelsPromises[cacheKey];
      if (inflight) return inflight;
    }
    const generation = (modelLoadGeneration[cacheKey] ?? 0) + 1;
    modelLoadGeneration[cacheKey] = generation;

    catalog.modelsByKey[cacheKey] = {
      loading: true,
      loaded: existing?.loaded ?? false,
      error: "",
      models: existing?.models ?? [],
      defaultKey: existing?.defaultKey ?? "",
    };
    bump();

    // Only the latest request writes to the cache; older requests still return their own state to the caller.
    const commit = (state) => {
      if (modelLoadGeneration[cacheKey] === generation) {
        catalog.modelsByKey[cacheKey] = state;
        bump();
      }
      return state;
    };

    const run = (async () => {
      try {
        const [listRes, defaultRes] = await Promise.all([
          api.fetchModels(project.server, dir),
          api.fetchDefaultModel(project.server, dir),
        ]);
        if (!listRes.ok) {
          return commit({
            loading: false,
            loaded: false,
            error: tr("error.models.load", { detail: errorText(listRes) }),
            models: existing?.models ?? [],
            defaultKey: existing?.defaultKey ?? "",
          });
        }
        const listed = listRes.json?.data;
        let rawModels = Array.isArray(listed) ? listed : [];
        let def = defaultRes.ok && defaultRes.json?.data ? defaultRes.json.data : null;
        if (!rawModels.length) {
          // Folder-added project not yet in the server registry: fall back to the server's default model catalog.
          const [fbList, fbDefault] = await Promise.all([
            api.fetchAllModels(project.server),
            api.fetchGlobalDefaultModel(project.server),
          ]);
          const fallbackData = fbList.json?.data;
          const fbModels = fbList.ok && Array.isArray(fallbackData) ? fallbackData : [];
          if (fbModels.length) {
            rawModels = fbModels;
            if (fbDefault.ok && fbDefault.json?.data) def = fbDefault.json.data;
          }
        }
        const models = normalizeModels(rawModels, (providerID, modelID) => Models.Get(providerID, modelID), tr);
        let defaultKey = "";
        if (def && typeof def.providerID === "string") {
          defaultKey = modelKeyOf(def.providerID, def.modelID ?? def.id ?? "");
        }
        return commit({
          loading: false,
          loaded: true,
          error: models.length ? "" : tr("error.models.none"),
          models,
          defaultKey,
        });
      } catch (err) {
        return commit({
          loading: false,
          loaded: false,
          error: tr("error.models.load", { detail: String(err) }),
          models: existing?.models ?? [],
          defaultKey: existing?.defaultKey ?? "",
        });
      }
    })();

    modelsPromises[cacheKey] = run;
    void run.finally(() => {
      if (modelsPromises[cacheKey] === run) delete modelsPromises[cacheKey];
    });
    return run;
  }

  function findModel(project, modelKey) {
    const state = catalog.modelsByKey[modelCacheKey(project.server, project.path)];
    return state?.models.find((m) => m.key === modelKey);
  }

  return {
    catalog,
    syncServers,
    serverByKey,
    serverName,
    findProject,
    taskServer,
    anyProjectsLoading,
    projectErrorSummary,
    compareProjectsByUpdated,
    fetchServerProjects,
    fetchProjects,
    loadModelsFor,
    findModel,
    rebuildProjects,
  };
}

module.exports = { createCatalog };
