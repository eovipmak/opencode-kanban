**English** · [Tiếng Việt](architecture.vi.md)

# Architecture

This document describes the runtime architecture, host contracts, data flow and module boundaries of the OpenCode Kanban plugin. See [README.md](../README.md) for the user-facing feature guide and [development.md](development.md) for tooling and release rules.

## Runtime layout

`plugin/init.ts` is the CommonJS window entry loaded by OpenCode Desktop. It owns state, event handlers, host contributions and wiring; focused plain CommonJS modules under `plugin/lib/` hold reusable logic and UI builders. The host loads local modules relative to the entry file, so every file under `plugin/lib/` must stay plain CommonJS (no TypeScript syntax) and must be copied by `install.ps1`.

| Module | Responsibility |
| :--- | :--- |
| `plugin/init.ts` | Window entry (`plugin.defineWindow`): state, task lifecycle, catalog orchestration, host signals, contributions and UI composition |
| `lib/core.js` | Compatibility facade re-exporting the original pure helper surface |
| `lib/paths.js` | Path canonicalization, same/overlap comparisons and `/api/location` response parsing |
| `lib/text.js` | `fold`, initials, task title derivation and preview truncation |
| `lib/models.js` | Model/variant keys, variant labels, model normalization, snapshots and saved selection helpers |
| `lib/tasks.js` | Busy-project lock, queue ordering, queue transitions and queued start planning |
| `lib/schema.js` | Shared runtime constants, limits, delays and settings-related timings |
| `lib/settings.js` | Settings descriptors (options, icons, i18n keys) and option label/validation helpers |
| `lib/prefs.js` | Prefs defaults, normalization, patch and saved-selection helpers |
| `lib/format.js` | HTTP error text extraction and server state labels |
| `lib/http.js` | Host `Server` transport wrapper, URL encoding and endpoint URL builders |
| `lib/session-api.js` | Session create, prompt, interrupt and read endpoints |
| `lib/catalog-api.js` | Project, location and model REST endpoints |
| `lib/catalog.js` | Server/project/model catalog state, coalesced loads, cache and generation guards |
| `lib/native-pick.js` | Remote `Layout.OpenProject` flow controller (draft-tab detection/absorption and pending pick retries) |
| `lib/ui-kit.js` | Typography tokens, hairline/dot/tile primitives and task display formatting |
| `lib/ui-home.js` | Home page Kanban card builders |
| `lib/ui-board.js` | Fullscreen board header, toolbar, columns, cards and board screen builders |
| `lib/ui-compose.js` | Compose/edit task screen builders |
| `lib/ui-modals.js` | Project/server/model/settings modal overlays and modal frame builders |

## Host contract

| Property | Value |
| :--- | :---: |
| Plugin id | `opencode-kanban` |
| Entry | `init.ts` |
| GUI contract | `1.22` (OpenCode Desktop 2.7.x) |
| Capability | `server-write` only |
| Stores | `tasks`, `prefs` |
| Runtime deps | none (`@opencode/plugin@2.7.0` and `@opencode/ui` are provided by OpenCode Desktop) |

The entry uses the CommonJS style of OpenCode's built-in GUI plugins (`require("@opencode/plugin")`, `require("@opencode/ui")`, `module.exports = plugin.defineWindow(...)`). Local modules are loaded with `require("./lib/<file>.js")`; `plugin/lib/core.js` keeps its public export surface stable for tests and consumers while helpers are split across sibling modules.

## Host contributions

- `ctx.AddDialog({ id: "board", size: "fullscreen", radius: 12, render, onDismiss })` registers the fixed Kanban dialog. The host draws the overlay, frame and `Esc`/click-outside handling; the plugin draws its own close button (`hideClose: true`) so `boardOpen` and the titlebar pill stay in sync. Because `Dialog.Close()` does not call `onDismiss`, the plugin resets state itself in `closeBoard()`.
- `ctx.AddSlot({ id: "home-kanban", at: "home.main", order: 30 })` mounts the compact Kanban card on Home. The slot render callback captures the latest Home directory/server (`homeDirectory`/`homeServer`) for the dialog's "+ New task" button and the new-task command.
- `ctx.AddTitlebarItem({ id: "toggle", alwaysInTitlebar: true, show, run })` adds the Kanban pill, with `pressed` reflecting `boardOpen && Dialog.IsOpen("board")`.
- `ctx.AddCommand` registers `open` (with slash `/kanban`) and `new-task`, both in command group `Kanban`.
- `AddWindow`/`Windows` are not used.

## Dialog, screens and overlays

The Kanban dialog has two base screens: the board (header, toolbar, four columns) and compose/edit (prompt, title, execution section, footer). Pickers and settings are **overlays inside the same dialog** (`modal-layer` pinned to the dialog edges with a dark backdrop and an `overlay` shadow) because the host allows only one plugin dialog at a time. Modal state is `"" | "project" | "server" | "model" | "settings"`. Choosing a project closes the overlay (`chooseProject` clears `modal`) and opening compose also clears any open modal. The underlying screen keeps rendering behind the modal layer.

Rendering is memoized with `view.Memo`; the version string includes store/signal versions, screen state, query/filter state, editor versions, locale id and live session summaries so the host only rebuilds when something visible changes.

## Adding projects

Project picker → server picker. Local and remote servers use different host flows:

- **This machine (`isLocal`)**: close the modal, call `Workspace.PickDirectoryAsync` (native OS folder dialog), then `GET /api/location?location[directory]=…`, re-read `GET /api/project`, select the returned project and load its models. The Kanban dialog stays open. The `folder.*` i18n keys cover this local flow.
- **Remote servers (SSH, WSL, other loopback)**: close the Kanban dialog and call `Layout.OpenProject(serverKey, "Open project")` so OpenCode opens its native "Open project" dialog (path field, breadcrumb, folder tree, recent projects, Cancel / Select folder). The plugin does not draw its own folder picker and never calls `/api/fs/list`.

### Remote native pick protocol

`Layout.OpenProject` returns no callback and has a fixed side effect: after the user picks a folder, the host registers the project, switches server and opens a "new session" draft tab. `lib/native-pick.js` handles this:

1. Before opening the dialog, snapshot tabs (`id`, `kind`, `server`, `directory`, `active`), the previous active tab and the project `updatedAt` baseline (loaded while the user picks if the list was not loaded yet).
2. On `Tabs.Changed`, `App.RouteChanged` or `Servers.Changed`, look for a new draft tab or an existing draft tab whose server/directory changed. If it is new, close it with `Tabs.Close` and restore the previous tab with `Tabs.Focus`, then match the draft directory against `/api/project` and reopen Kanban immediately on the compose screen or filtered board.
3. If no draft tab is seen yet, retry quickly (`0.1s + 0.06s × attempt`, up to 12 attempts); signals may arrive out of order. Pending picks time out after 120 seconds. Fallback matching selects a new project or one with an increased `updatedAt`.
4. If the user cancels the native dialog, Kanban stays closed; reopening Kanban or picking another flow clears the pending state.

## Server API

Every request passes `options.server` to `Server.RequestAsync` and uses `Server.EncodeUri` for path/query encoding.

| Method | Endpoint | When used |
| :---: | :--- | :--- |
| `GET` | `/api/project` | Load projects for every `ready` server (project picker, refresh, after adding a project) |
| `GET` | `/api/location?location[directory]=…` | Register a folder picked through the local "Add project" flow |
| `GET` | `/api/model?location[directory]=…` | Load models of the composed project |
| `GET` | `/api/model/default?location[directory]=…` | Load the project's default model |
| `GET` | `/api/model`, `/api/model/default` | Fallback when a folder-added project is not yet in the server registry |
| `POST` | `/api/session` | Create a session with `{ title, model: { id, providerID, variant? }, location: { directory } }` |
| `POST` | `/api/session/{id}/prompt` | Send the task prompt with `delivery: "queue"` |
| `POST` | `/api/session/{id}/interrupt` | Stop a task, delete a running task, or enforce a timeout |
| `GET` | `/api/session/{id}` | Read the final `outcome` once after the session stops |

No calls are made to `/api/provider`, `/api/session/active` or `/api/fs/list`.

## Host services and components

| Area | Usage |
| :--- | :--- |
| Dialogs & UI | `Dialog.Open/Close/IsOpen`, `ui.dialogHeader`, `ui.listbox`, `ui.virtualList`, `ui.badge`, `ui.divider`, `ui.option`, `ui.serverIndicator`, `ui.field` (full-width fields pass `w: "full"`) |
| Projects & remote | `Servers.List/Changed/Health`, `Layout.OpenProject`, `Workspace.PickDirectoryAsync`, `Server.EncodeUri`, `Server.CanWrite`, `Servers.Current` |
| Sessions & tabs | `Sessions.Get/Changed/Routed/SetOwner` (owner badge `Kanban`), `Tabs.List/Open/Close/Focus/Changed`, `App.RouteChanged` |
| Models | `Models.Get/Changed` for model/provider names and catalog refresh |
| Notifications | `Toast.Show` for short feedback, `Notifications.Notify` + `App.Announce` for completion/failure, `App.SetBadge` for running + queued count |
| State & i18n | `Store.Value` for `tasks`/`prefs`, `ctx.CreateSignal`, `ctx.CreateEditor`, `I18n.T/Date/Changed` |
| System & lifecycle | `System.Now/RandomId`, `ctx.Disposing` |
| Host call failure handling | Calls that can fail (`Dialog.*`, `Tabs.Open`, `Sessions.SetOwner`, notifications, etc.) are wrapped in `try`/`catch` and logged via `console.warn` |

`Layout.OpenProject` runs in the window half and needs no extra capability; `server-write` covers creating sessions, sending prompts and interrupting sessions.

## Catalog, cache and loading

- Projects are keyed by `server + id` (`projectKeyOf`); models are keyed by `server + directory` (`modelCacheKey`).
- `Servers.List()`, `Servers.Changed` and `Servers.Health(key)` populate the server list; `/api/project` is only requested for servers with `state === "ready"`. Non-ready servers still appear in the server picker with their state.
- When `force` is false, in-flight loads are coalesced per cache key through `projectsPromises`/`modelsPromises` and a loaded cache entry returns immediately. `force = true` always starts a fresh request.
- Generation counters (`projectLoadGeneration`/`modelLoadGeneration`) ensure late responses from older requests never overwrite newer state.
- `Models.Changed` refreshes models of the project currently being composed.
- Legacy tasks without `server` infer it from a project with matching id and path, defaulting to `local`.

## Queue and project lock

- `core.hasBusyConflict` + `pathsOverlap` lock tasks on `server + path`, including nested parent/child directories. Paths are case-insensitive only for Windows-style paths (drive letter, UNC or backslash). Re-evaluated on task store changes, server changes, and after a task ends.
- `queueTask` is the single transition into `Queued` (automatic queue on busy project and drag into Queued); it appends via `core.appendToQueue`.
- Queued order uses `queueOrder` (1-based) with `core.moveQueuedTask` for card up/down buttons; legacy queued tasks without `queueOrder` order by `queuedAt`.
- `core.planQueuedStarts` computes which queued tasks can start now: server ready, no busy conflict, and no conflict with starts planned in the same pass.
- Deleting a running task sends `interrupt` before removal; a task deleted while its session is being created interrupts the freshly created session.
- A task whose server is not ready stays queued and starts automatically when `Servers.Changed` reports the server ready again.
- Auto-retry re-queues failed tasks up to `prefs.autoRetryLimit` with a new session and `retryCount`; timeout captures `prefs.timeoutMinutes` per run, interrupts, fails with `Timed out after N min.` and lets the queue advance.

## State and lifecycle

- A single `bump()` signal (`changed.Fire()` / `changed.Version()`) drives UI invalidation and titlebar refresh.
- `ctx.Disposing` sets `disposed = true`, clears the pending native pick, cancels the reconcile timer and clears the badge; async work, toasts, badge updates, reconciliation and queue processing check the flag so nothing touches the host after teardown.
- Reconciliation reads live state from `Sessions.Get()` + `Sessions.Changed` (no polling of `/api/session/active`). When a session stops, it reads `GET /api/session/{id}` once, with a sparse 5-second fallback loop and a fallback to host `Session` state if the REST call fails. A 15-second start grace prevents marking a session failed before it starts.
- Home context is captured in the Home slot render callback instead of being mutated in `renderKanban`.
- Timings and limits are centralized in `lib/schema.js` (for example pick retry delays, reconcile delays, 15s start grace, 60s minute constant).
- `quickTaskAction` is shared by Home rows and board cards; `uiState` exposes read/write accessors to UI modules without leaking mutable top-level bindings.

## Storage

Host `Store` keeps two shared stores:

- `tasks`: task records including `server`, `queueOrder`, `retryCount`, `timeoutMinutes`, `seenRunning` and timestamps.
- `prefs`: `lastProjectID`, `lastProjectServer`, `lastModelByProject` (keyed by `projectKeyOf(server, id)` with legacy local key fallback), `lastVariantByModel`, `autoRetryLimit`, `timeoutMinutes`.

Old tasks/prefs without a server are treated as `local`; missing or invalid settings default to `0` (off). `lib/prefs.js` normalizes stored prefs against the settings descriptors in `lib/settings.js`.

## i18n

- Every visible string goes through `tr(key, args)` → `I18n.T`, except the brand name "Kanban" and command group "Kanban".
- Catalogs `plugin/locales/en.json` and `plugin/locales/vi.json` have 212 keys each with parity, including plural `.one`/`.other` variants and compose labels.
- `I18n.Changed` triggers a redraw and titlebar refresh; `I18n.Date(ts, "time")` formats "Done at …".
- UI text lives in `lib/ui-*.js`; the i18n test scans the whole plugin runtime for literal `tr()`/`t()` keys and descriptor keys (`helpKey`, `labelKey`, `hintKey`, `offKey`, `unitKey`) to ensure every catalog key is referenced and every referenced key exists in both locales.
