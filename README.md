# OpenCode Kanban Plugin

A GUI plugin for **OpenCode Desktop V2**: it adds a **fixed Kanban dialog** (opens fullscreen inside the OpenCode window, not a free-floating secondary window) and a compact **Kanban card on the Home page** for creating and running tasks by **project** (this machine or another SSH server), **model**, **effort (variant)** and **prompt**.

- Plugin id: `opencode-kanban`
- GUI contract: `1.22` (OpenCode Desktop 2.7.x)
- Language: TypeScript, running directly inside OpenCode Desktop (no build step)
- Localized UI following OpenCode's locale through the host `I18n` (`plugin/locales/en.json`, `plugin/locales/vi.json`; 212 keys per catalog, en/vi parity)
- Required capability: `server-write` only (create sessions, send prompts, stop sessions) — the `windows` capability is no longer used

> Repository documentation and code comments are in English. `plugin/locales/vi.json` remains the Vietnamese UI locale (product localization).

## UI following OpenCode's design system

The UI closely follows how OpenCode Desktop lays out its own interface (references: `packages/desktop/plugins/*`, `packages/desktop/apps/desktop/src/shell/view/home.rs` and the `@opencode/ui` component set):

- **Host dialog**: Kanban is a `ctx.AddDialog` with id `board`, `size: "fullscreen"`, opened via `Dialog.Open("board")` — the host draws the overlay, frame and `Esc`/click-outside handling; closing uses the plugin's own `×` button (`closeBoard()`), and the host's `onDismiss` resyncs state when the user presses Esc or clicks outside.
- **Type**: body 13/20 tracking `-0.04`; heading 13 medium lineHeight 16; title 15 medium tracking `-0.13`; notes 12/16; colors `text-strong` / `text-chrome` / `text-muted` / `text-faint`.
- **Surfaces**: dialog body `bg-base`; Kanban columns `surface-1` with radius 8; cards `bg-base` with a 0.5 `border-weak` border and radius 6.
- **Dividers**: the host's `ui.divider` with color `border-base`.
- **Buttons**: `contrast` for the primary action (such as "Create & run"), `neutral` for secondary buttons, `ghost` for Cancel, `ghost-muted` for inline row action icons; standard sizes 28 / 24 / 20.
- **Selectable rows**: `hover: "surface-hover"`, `press: "surface-press"`, `hoverTransition: "instant"`, radius 6, height 32–68 depending on content.
- **Host components**: the dialog header uses `ui.dialogHeader`; letter tiles use avatar tokens (`avatar-orange`…`avatar-purple`, `avatar-text`, `avatar-ring`), server badges use `ui.badge`, server status uses `ui.serverIndicator` + `Servers.Health()`, long model lists use `ui.virtualList`.
- **Not used**: accent-colored tiles, multi-colored badges or strong colored backgrounds; status is shown with a small 6px dot plus status-colored text.

### Kanban dialog (fullscreen, fixed)

- Opened from the **Kanban** button in the titlebar, the command palette (`Kanban: Open Kanban window`, `Kanban: Create new task`), the `/kanban` slash command, or the Kanban card on Home.
- **Dialog header**: `ui.dialogHeader` with title **Kanban**, description `N tasks · N running · N queued` (localized), and an `×` close button (`board-close`).
- **Toolbar**: **Search tasks…** field (magnifier icon, Clear button), project filter button (ghost, switching to neutral while filtering), settings gear button, reload button, **+ New task** button (contrast).
- **Four-column board**: To do → Queued → In progress → Done. Columns use a `surface-1` background; the column header has a colored dot + name + count. There is only **one** **+ New task** button, in the toolbar (no repeated `+` at the top of columns and no "create first task" button when the board is empty).
- **Card**: title 13 medium, prompt excerpt 13 regular in muted (2 lines), meta line `project [· server] · model [· effort]` 12px faint (with a `server` icon when the task belongs to a remote server), status line (loader + label, "Waiting for project to be free" dot, "Done at HH:mm" via `I18n.Date`, red error text), row of `ghost-muted` 20px action icons; **Run** as a small `neutral` button.
- **Delete confirmation** inline on the card (red border, Cancel / Delete buttons).
- **Clear done**: the Done column header shows a small `ghost-muted` icon button while the column is not empty; clicking it shows an inline confirmation inside the column and then removes the done/failed tasks currently shown there (sessions are kept, the toast reports how many tasks were removed). Cancelling, switching to compose, changing the project filter or closing the board resets the confirmation.
- **Notifications**: host `Toast.Show` (info / success / error, icon + duration); dock/taskbar badge via `App.SetBadge`; system notifications via `Notifications.Notify` + `App.Announce`.

### Task compose screen (inside the Kanban dialog)

- Header: back button + 15 medium title + 13 muted description + `×` button that closes the dialog; hairline; fixed footer (hairline + `Ctrl/Cmd + Enter` hint + Cancel / Create task / Create & run).
- Middle scroll area, max width 640px, padding 16, blocks spaced 20:
  - **Prompt**: full-width multiline field (min 160 / max 300), `Ctrl/Cmd + Enter` to save.
  - **Title**: full-width field, optional.
  - **Execution**: section label 13 regular muted + `bg-base` panel with a hairline border containing these rows:
    - **Project**: 16px icon + "Project" + project name + path (plus server name for SSH projects) + chevron.
    - **Model**: 16px icon + "Model" + model name + `provider · modelID` + chevron.
    - **Effort**: 16px icon + full-width segmented control (`Default` + the model's variants: None / Minimal / Low / Medium / High / XHigh / Max), hidden when the model has no variants.
  - Errors are shown as a 13px red text line (no red background banner).
- Opening the compose screen (new or edit task) clears any open picker modal.

### Modal overlays inside the Kanban dialog (project / server / model pickers / settings)

The pickers are **overlays contained inside the Kanban dialog** (`modal-layer` pinned to all four dialog edges, dark backdrop `#00000040`/`#00000080`, radius 12 card + `overlay` shadow): the host allows only one plugin dialog open at a time, so a second stacked dialog is not possible; the underlying screen keeps rendering behind the overlay. The card uses `ui.dialogHeader` (`hideClose: true`, draws its own back/`×` buttons) and `ui.listbox` / `ui.virtualList`.

- **Project picker**:
  1. Modal header: title "Select project" (or "Filter by project"), counter `filtered/total`, `×` close button.
  2. Search field (`Search projects…`), filtering by name, path or server name across all servers (or within the server currently in view).
  3. **+ Add project** row at the top of the panel → opens the **server picker** modal (inside the same dialog).
  4. Flat project list, each row: 24px letter tile (host avatar tokens) + project name + [server badge via `ui.badge`] + path + checkmark if selected.
     - Sorted by most recent activity as recorded by the server itself (`time.active` / `time.updated` of `/api/project`, i.e. `updatedAt`), newest first, then by name; gathered from every server, each project once — the plugin does not keep its own "recent" list.
     - Filter mode adds an **All projects** row at the top of the list.
  5. **Other projects** row at the bottom of the list (when not searching) → opens the **server picker** modal in project-browse mode.
  - Choosing a project (or applying a filter) closes the picker overlay (`chooseProject` clears `modal`) and returns to the compose screen / filtered board.
- **Server picker**: header with back button + `×`; `Search servers…` field; list panel with a `surface-1` background:
  - **This computer** (server `local`) first: `monitor` icon + `ui.serverIndicator` + machine name + secondary text "This computer".
  - SSH servers from `Servers.List()`: `terminal` icon + `ui.serverIndicator` (health from `Servers.Health(key)`, locked when `auth`, spinner when `starting`) + server name (plus status when not `ready`, or "Could not load projects") + chevron.
  - **Add project** mode — reuses OpenCode's own "Add project" flow:
    - **This machine** (`isLocal`) ⇒ `Workspace.PickDirectoryAsync` (native OS folder dialog) → `GET /api/location?location[directory]=…` → re-read `GET /api/project` → select the newly added project and load its models; **the Kanban dialog stays open**.
    - Other servers (SSH, WSL, other loopback) ⇒ close the Kanban dialog and call the host's **`Layout.OpenProject(serverKey, title)`** — opens OpenCode's native **"Open project" dialog** (Open project title + server name, path field, `root` / `/` / `workspaces` / `…` chips, breadcrumb, folder tree, recent-project chips, Cancel / Select folder). The plugin does not draw its own folder picker and never calls `/api/fs/list`.
      - When the user picks a folder, the host registers the project, switches server and opens a "new session" draft tab in the main window (a fixed side effect of `Layout.OpenProject`). The plugin detects the draft tab that just opened/changed via `Tabs.List()`, `Tabs.Changed`, `App.RouteChanged`, `Servers.Changed`, **immediately closes that new draft tab** (`Tabs.Close`) and **restores the previously active tab** (`Tabs.Focus`) — so no "new session" tab stays open and the UI does not stutter; it then matches the draft directory against `/api/project` (with a fallback to a new project / increased `updatedAt`) and **reopens the Kanban dialog right away** on the compose screen / filter with the selected project (also when the folder already had a project, or when the user was already on a draft tab and the host changed that tab in place).
      - If the user cancels the native dialog, Kanban stays closed; reopening Kanban from the titlebar/Home clears the pending state.
  - **Browse projects** mode: choosing a server returns to the project modal filtered to that server's projects (with a context bar at the top of the list: server icon + name + `×` "Show all servers" button).
- **Model picker**: header "Select model" + counter; search field + virtualized list via `ui.virtualList` grouped by provider, each model has a 24px letter tile, model name, model ID and checkmark; list and variants come from the exact server/project via `/api/model` + `/api/model/default`, model/provider names come from the host's `Models.Get()`.
- Loading / empty / error states + a small `neutral` **Retry** button.
- **Settings modal** (gear button in the toolbar): **Auto-retry failed tasks** segmented control (Off / 1 / 2 / 3) and **Task timeout** segmented control (Off / 5 / 15 / 30 / 60 min), stored in `prefs` (`autoRetryLimit`, `timeoutMinutes`).

### Kanban card on the Home page

- Lives in the `home.main` slot (Home's session column, max width ~720px, right below the search box and above the session list).
- Header row in the style of Home's "Projects" section: **Kanban** text 13 medium muted + task count + "N running / N queued"; on the right are `ghost-muted` icons (collapse/expand chevron, reload) and a small `neutral` **+ New task** button — the only create-task button on Home.
- `surface-1` panel, radius 8, hairline border: up to 5 tasks, ordered In progress → Queued → To do → Failed → Done; each row is 46px tall with a status glyph, title, meta line `project [· server] · model [· effort]`, status label and 1 quick-action icon (run / cancel queue / stop / run again); click the row to open the session or edit the task.
- Footer row "Open Kanban board [· N more tasks]" with a chevron — opens the fixed Kanban dialog.
- When there are no tasks: "No tasks yet" title + description (no extra **New task** button duplicating the header row).
- Clicking **New task** / **Edit** on Home opens the Kanban dialog on the compose screen.

### Kanban entry points

- **Kanban** button in the titlebar (pill with a checklist icon; `pressed` while the Kanban dialog is open).
- Command palette: `Kanban: Open Kanban window`, `Kanban: Create new task` (command group `Kanban`); slash `/kanban`.
- Kanban card right on the **Home** page.

## Per-project queue (2 tasks in the same project)

- Each task creates **its own session** in the project when it runs; the plugin locks on the **(server, project)** pair (paths compared after normalization, including nested parent/child folders; case-insensitive only for Windows-style paths) so two agents never edit the same folder at the same time. Two different servers with the same path (for example `/srv/app` on two SSH machines) still run in parallel.
- Busy project → the second task goes to the **Queued** column (no session created yet), FIFO order by default, and starts automatically when the previous task finishes / stops / is deleted.
- Queued cards have **move up / move down** icon buttons to change the order (stored as `queueOrder` on queued tasks; the next task to start always comes from the head of the queue). Legacy queued tasks without `queueOrder` order by `queuedAt`.
- There is a **Cancel queue** button (or drag the card back to To do); drag a card into **Queued** to queue it manually.
- Other projects still run in parallel.
- Deleting a running task sends `interrupt` before deleting; if the task is deleted while its session is being created, the freshly created session is interrupted too.
- Task server not ready yet → the task stays queued and starts automatically when the server becomes ready (`Servers.Changed`).

## Task features

- **Multi-server**: each task stores `server` (`ServerInfo.key`: `local` or `ssh:<id>`…). Every task API call (`/api/session`, `/api/session/{id}/prompt`, `/interrupt`, `/api/session/{id}`) passes `options.server`; live state comes from `Sessions.Get(sessionId, server)` + `Sessions.Changed`; opening a session uses `Tabs.Open({ server, sessionId })`; system notifications include `server`; the project picker loads `/api/project` from **every `ready` server** (including SSH) via `Servers.List()` + `Servers.Changed`.
- **Running a task**: `POST /api/session` with `{ title, model: { id, providerID, variant? }, location: { directory } }`, then `POST /api/session/{id}/prompt` (`delivery: "queue"`), sent to the task's server; the session is labeled via `Sessions.SetOwner(..., { badge: "Kanban" })`.
- **Effort**: taken from the model's `variants` (`/api/model`), defaulting to `experimental.defaultVariant` when present; stored on the task (`model.variant`), sent with the session, remembered per model (`prefs.lastVariantByModel`), shown on the card meta line.
- **Tracking**: uses the host's `Sessions.Get()` + `Sessions.Changed` (no polling of `/api/session/active`); only calls `GET /api/session/{id}` **once** after the session stops to read the final `outcome`, with a sparse fallback reconciliation loop (5 seconds) and a fallback to the `Session` state if the REST call fails; automatically moves tasks to Done / Failed.
- **Auto-retry**: when `prefs.autoRetryLimit` is set (Settings modal, Off / 1 / 2 / 3), a failed task is re-queued automatically (up to the limit) with `retryCount` incremented, a new session on the next attempt and an info toast `Retrying task (N/limit)`; the card footer shows the retry count. The streak resets when the task completes, is stopped, or is started manually.
- **Timeout**: when `prefs.timeoutMinutes` is set, each run captures `timeoutMinutes` at start; during reconciliation a run that exceeds it sends `interrupt`, marks the task failed with `Timed out after N min.` and lets the project queue advance (auto-retry applies if enabled).
- **Card actions**: Run / Run again, Stop (interrupt → back to To do), Open session, Edit, Delete (inline confirmation), Cancel queue, Queue move up / move down (queued tasks), drag and drop between columns.
- **Notifications**: host `Toast.Show` for short feedback; `Notifications.Notify` + `App.Announce` when a task completes / fails (clicking opens the session on the right server); `App.SetBadge` shows the number of running + queued tasks on the dock/taskbar.
- **Storage**: `tasks` store (tasks, with `server`, `queueOrder`, `retryCount`, `timeoutMinutes`) and `prefs` (`lastProjectID`, `lastProjectServer`, `lastModelByProject` keyed by project key `server + id`, `lastVariantByModel`, `autoRetryLimit`, `timeoutMinutes`), shared across windows. Old tasks/prefs without a server are treated as `local` (backwards compatible); missing settings default to off (`0`).

### Task statuses

| `status` | Column shown | Meaning |
|---|---|---|
| `todo` | To do | Not started, or stopped / un-queued |
| `queued` | Queued | Queued waiting for the project to be free, no session yet |
| `doing` | In progress | Session created and prompt sent; being tracked |
| `done` | Done | Session ended with `outcome: succeeded`, or dragged manually |
| `failed` | Done (red text) | Session failed / did not start / prompt could not be sent |

## Installation

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

The script copies the whole `plugin/` folder (`plugin.toml`, `package.json`, `init.ts`, `lib/core.js`, `locales/` and anything else under `plugin/`) into `%USERPROFILE%\.config\opencode\plugins\opencode-kanban\`. It stages the copy and replaces the target folder wholesale, so files that no longer exist in the source (such as a stale `init.js`, or files removed from `lib/` or `locales/`) are deleted instead of lingering.

Then in **OpenCode Desktop → Settings → Extensions → Plugins**: enable **Kanban** and approve the `server-write` capability (changing files will ask for confirmation again).

Uninstall: `.\install.ps1 -Uninstall`.

## Project structure

```text
opencode-kanban-plugin/
├── README.md
├── AGENTS.md               # project rules: clean version releases from main when version bumps
├── .gitignore
├── package.json            # dev scripts (typecheck, lint, test, verify, install-plugin) + devDependencies
├── package-lock.json
├── tsconfig.json           # extends @opencode/plugin/gui-experimental/tsconfig.json (extra strictness flags)
├── install.ps1             # installs / uninstalls the whole plugin/ folder into ~/.config/opencode/plugins
├── scripts/
│   └── lint.mjs            # dependency-free static lint (markers, any, empty catch, i18n, versions)
├── tests/                  # node:test suites + simulated host/server harness (run with native TS stripping)
├── .github/
│   └── workflows/
│       ├── ci.yml          # CI: npm ci + npm run verify on ubuntu-latest with Node 26
│       └── release.yml     # Release: verify + GitHub Release v<version> when a push to main bumps the version
└── plugin/                 # runtime folder copied as a whole by install.ps1
    ├── plugin.toml         # GUI plugin manifest (id, contract 1.22, capabilities, stores)
    ├── package.json        # plugin package name: opencode-kanban
    ├── init.ts             # entry: plugin.defineWindow, logic + UI (ui.*, no JSX), host contributions
    ├── lib/
    │   └── core.js         # pure helpers (paths, text, models, tasks) - plain CJS local module via require("./lib/core.js")
    └── locales/            # host I18n catalogs (212 keys each, en/vi parity)
        ├── en.json         # English UI
        └── vi.json         # Vietnamese UI (product localization)
```

## Architecture

- **Window half entry**: `plugin/init.ts` uses the CommonJS entry style of OpenCode's built-in GUI plugins (`require("@opencode/plugin")`, `require("@opencode/ui")`, `module.exports = plugin.defineWindow(...)`) and exports `plugin.defineWindow(...)`, uses `ui.*` and `ctx.services` (`Server`, `Servers`, `Sessions`, `Models`, `Store`, `Tabs`, `Notifications`, `Dialog`, `Layout`, `Workspace`, `System`, `Toast`, `I18n`, `App`). Pure helpers live in `plugin/lib/core.js`, a dependency-free CommonJS local module loaded from `init.ts` with `const core = require("./lib/core.js") as CoreLib;` (hosts load local plugin modules relative to the entry file), so the runtime folder must include `lib/` next to `init.ts` — `install.ps1` copies the whole `plugin/` tree.
- **Pure helpers (`plugin/lib/core.js`)**: plain JavaScript CommonJS module (no TypeScript syntax, so any host runtime can load it). Path normalization shared by picker matching, local project add and the queue lock (`canonicalPath`, `samePath`, `pathsOverlap`, `leafName`, `parseApiLocation`); text helpers (`fold`, `initialOf`, `deriveTitle`, `previewText`); model helpers (`modelKeyOf`, `projectKeyOf`, `modelCacheKey`, `variantLabel`, `snapshotModel` — renamed from `stripModel`, `normalizeModels`); task helpers (`hasBusyConflict`, `compareQueued`, `appendToQueue`, `moveQueuedTask`, `compareTasksInColumn`, `homeTaskOrder`). They are deterministic, have no host dependencies and are unit-tested directly in `tests/`.
- **Host contributions**: `AddDialog` (id `board`, size `fullscreen`, `onDismiss`), `AddSlot` at `home.main`, `AddTitlebarItem` (Kanban pill, `pressed` follows dialog state), 2 `AddCommand` (open Kanban / create new task, command group `Kanban`; the open command also registers slash `/kanban`). `AddWindow`/`Windows` are no longer used.
- **Kanban dialog**: only 2 base screens: the Kanban board (header `ui.dialogHeader` + close button + toolbar + 4 columns) and compose/edit task (back + title + close button + footer). When a project / server / model picker opens, the plugin draws a **modal overlay inside the Kanban dialog itself** (`buildModalOverlay` → `modal-layer` pinned to the 4 dialog edges + `project-modal` / `server-modal` / `model-modal`, `modal` state: `"" | "project" | "server" | "model" | "settings"`). The base screen keeps rendering behind it. Choosing a project in the picker sets `modal = ""` (`chooseProject`), closing the overlay; opening compose (new or edit) also clears any open modal.
- **Adding projects**: project modal → server modal. The **local** server calls `Workspace.PickDirectoryAsync`, then `GET /api/location?location[directory]=…` + re-reads `/api/project` to select the real project (the dialog stays open; the `folder.*` i18n keys are used for this local flow). **Remote** servers close the Kanban dialog and call `Layout.OpenProject(serverKey, "Open project")` so OpenCode opens its native **Open project** dialog (pick folder → host registers the project + opens a draft tab). The plugin catches the tab/server/route signal as soon as the host opens the draft tab, **closes the new draft tab + `Tabs.Focus` back to the previous tab** so no jarring "new session" appears, matches the draft directory against `/api/project`, and reopens the Kanban dialog with that project selected. No self-drawn folder picker, no `/api/fs/list` calls, no `prefs.addedProjects`/`reconcileAddedProjects()`.
- **Server API** (every request carries `options.server`): `GET /api/project`, `GET /api/location` (registers a local project when a folder is picked), `GET /api/model?location[directory]=…`, `GET /api/model/default`, `POST /api/session`, `POST /api/session/{id}/prompt`, `GET /api/session/{id}` (only reads `outcome` after the session stops), `POST /api/session/{id}/interrupt`. No calls to `/api/provider`, `/api/session/active` or `/api/fs/list`.
- **Host services/components used**: `Dialog` + `ui.dialogHeader` (fixed Kanban dialog + modal overlay), `Layout.OpenProject` (native Open project dialog for remote servers), `Tabs.List/Open/Close/Focus/Changed` (detecting the draft tab the host opens after a folder pick, closing it and restoring the old tab, opening sessions), `Models.Get/Changed` (model/provider names, refreshed when the catalog changes), `Sessions.Get/Changed` (live state, `Sessions.SetOwner` badge), `Servers.Health` + `ui.serverIndicator`, `Workspace.PickDirectoryAsync` (this machine), `ui.badge`, `ui.divider`, `ui.virtualList`, `Toast.Show` (short notices), `Notifications.Notify` + `App.Announce` + `App.SetBadge`, `System.RandomId/Now` (task ids, timestamps), `Server.EncodeUri` (parameter encoding), `I18n.T/Date` + `locales/*.json` (strings and times). Host calls that can fail (`Dialog.Open`/`Close`/`IsOpen`, `Tabs.Open`, etc.) are wrapped in `try`/`catch` and log through `console.warn`.
- **Why `Layout.OpenProject` for remote servers**: it is the API the host itself uses for "Add project" — the Open project dialog is drawn by OpenCode (fixed in the main window, identical to the real UI) instead of rebuilding the folder tree/path bar. The API returns no callback/selected folder and always opens a draft tab + switches server, so the plugin uses that draft tab to learn the chosen directory, then closes the new draft tab and restores the old tab before reopening Kanban.
- **Server list**: `Servers.List()` / `Servers.Changed` / `Servers.Health(key)`; `/api/project` is only requested for servers with `state === "ready"`; servers that are not ready show their state in the server picker and can still be selected to view cached projects. The `servers` capability is not needed.
- **Cache and loading**: projects keyed by `server + id`; models keyed by `server + directory`; `Models.Changed` refreshes the models of the project being composed. When `force` is false, in-flight loads are coalesced per cache key through `projectsPromises` / `modelsPromises` (a second caller awaits the same promise, and a loaded cache entry returns immediately); `force = true` always starts a fresh request, and generation counters (`projectLoadGeneration` / `modelLoadGeneration`) make sure late responses from older requests never overwrite newer state.
- **Queue**: `core.hasBusyConflict` + `pathsOverlap` (lock on `server + path`, nested directories included, case-insensitive only for Windows-style paths; re-evaluated on task store changes, server reconnect/state changes, and after a task ends). `queueTask` is the single transition into the Queued column (used both for automatic queueing on a busy project and for dragging a card into Queued; it appends with `core.appendToQueue`); `core.moveQueuedTask` swaps queued positions (card up/down buttons), and `core.compareQueued` / `compareTasksInColumn` / `homeTaskOrder` share the ordering rules.
- **State and lifecycle**: a single `bump()` signal (`changed.Fire()` / `changed.Version()`) replaces the old `catalogVersion`/`formVersion` counters; `ctx.Disposing` sets `disposed = true`, and async work, toasts, badge updates, reconciliation and queue processing check the flag so nothing touches the host after teardown. The Home context (`homeDirectory`/`homeServer`) is captured in the Home slot's render callback instead of being mutated inside `renderKanban`. Magic timings live in named constants at the top of `init.ts`. Task quick actions are shared by the Home rows and board cards via `quickTaskAction`.
- **i18n**: every visible string goes through `tr(key, args)` → `I18n.T`, except the brand name "Kanban" and the command group "Kanban"; the catalogs `plugin/locales/en.json` + `vi.json` have 212 keys each with en↔vi parity (including plural `.one`/`.other` forms for a few count strings, the compose labels `compose.promptLabel`, `compose.projectLabel`, `compose.modelLabel`, `compose.effortLabel`, and `server.localSearchExtra`); `I18n.Changed` triggers a redraw + titlebar refresh.
- **Storage**: host `Store` (`tasks`, `prefs`); `prefs` holds `lastProjectID`, `lastProjectServer`, `lastModelByProject`, `lastVariantByModel`, `autoRetryLimit`, `timeoutMinutes`.

## Development

Requires Node `>= 22.18` (the project is developed on Node 26): tests run TypeScript files directly via Node's native type stripping with the built-in `node:test` runner — no build step and no extra dependencies.

```powershell
npm install
npm run typecheck
npm run lint
npm test
npm run verify         # typecheck + lint + test
npm run install-plugin
```

- `npm run typecheck` — `tsc --noEmit -p tsconfig.json` over `plugin/**/*.ts`.
- `npm run lint` — `node scripts/lint.mjs`: dependency-free static lint over `plugin/**/*.ts` and the catalogs; flags TODO/FIXME/HACK/XXX markers in comments, `debugger`, `console.log`, `@ts-ignore`/`@ts-expect-error`, empty `catch` blocks without a comment, `any` type annotations, hardcoded compose labels in `init.ts`, invalid JSON or key mismatches between `en.json` and `vi.json`, and version drift between `package.json`, `plugin/package.json` and `plugin/plugin.toml`.
- `npm test` — `node --test tests`: suites under `tests/*.test.ts`, including unit tests for `plugin/lib/core.js` and a simulated host/server harness that loads the plugin.
- `npm run verify` — runs typecheck, lint and tests in sequence (the same command CI runs).
- **CI** — `.github/workflows/ci.yml` runs `npm ci` and `npm run verify` on `ubuntu-latest` with Node 26 for every push and pull request.
- **Release rule** — a release happens when the version changes on `main`. Every push to `main` (direct commit or merged pull request) triggers `.github/workflows/release.yml`, which compares `package.json` `version` with the previous `main` commit: if unchanged, the workflow stops without releasing; if changed, it runs `npm ci && npm run verify` and creates a clean GitHub Release tagged `v<version>` (for example `v1.8.0`) on the pushed commit with the workflow `GITHUB_TOKEN` (`contents: write`, no personal token) and `gh release create --notes-file`. Release notes list the commits since the previous release (first-parent; merged PRs appear too), keep GitHub-generated PR notes when present, and end with a full changelog compare link; GitHub's automatic Source code archives stay attached. Existing release for the same version is skipped, so re-runs are safe. To release a meaningful update, bump the version together in `package.json`, `plugin/package.json`, `plugin/plugin.toml` and `package-lock.json` (patch for a small fix, minor for a feature, major for breaking changes), then commit and push to `main` or merge the PR into `main`. No tag push, no `gh` CLI and no separate changelog step are needed; pushes without a version bump and pushes to other branches do not create releases. The old `CHANGELOG.md` entries were imported into releases `v1.3.1`–`v1.7.2`; the file was removed and release notes now live in GitHub Releases.

### Technical notes

- `@opencode/plugin@2.7.0` and `@opencode/ui` are provided by OpenCode Desktop at runtime; the plugin needs no bundle and has no runtime dependencies.
- The Kanban dialog is registered with `ctx.AddDialog({ id: "board", size: "fullscreen", radius: 12, render, onDismiss })`; the `title` passed to the host is only the accessible name ("Kanban" in both locales) — the visible header is drawn by the plugin with `ui.dialogHeader`. Because Esc/click-outside go through `onDismiss` while `Dialog.Close()` does not call `onDismiss`, the close button is drawn by the plugin (`hideClose: true` + `iconButton` calling `closeBoard()`) so `boardOpen` and the titlebar pill always stay in sync.
- `ui.field` defaults to 280px wide; fields that need full width must pass `w: "full"` (already applied to Prompt, Title and the picker search fields).
- `Layout.OpenProject` only runs in the window half and needs no extra capability; `server-write` is for creating sessions/prompts/interrupts. After calling `Layout.OpenProject`, Kanban closes (because `plugin.dialog` sits above the host's `dialog.remote_picker` overlay); when the native dialog finishes, the host registers the project, switches server and opens a new draft tab. The plugin snapshots the tab list (`id`, `kind`, `server`, `directory`, `active`) before opening, then in the `Tabs.Changed`/`App.RouteChanged`/`Servers.Changed` handlers looks for the new draft tab (or an existing draft tab that just changed server/directory): if it is a new tab it calls `Tabs.Close(id)` + `Tabs.Focus(previousActiveTab)`, stores the draft's `directory` as the chosen folder and calls `checkPendingPick()` **immediately** (no timer wait) to match `/api/project` and reopen Kanban; if there is no match yet it retries quickly (0.1s + 0.06s × attempt, up to 12 attempts ≈ 6 seconds). If no new draft tab is seen (in case signals arrive out of order), it falls back to matching a new project / increased `updatedAt`.
- The model list uses `ui.virtualList` (only builds visible rows) inside `ui.listbox`; `rowKey` is stable per model/provider-group key.
- `Toast.Show` replaces the old hand-drawn banner; `Notifications.Notify` + `App.Announce` handle system/accessibility notifications; `App.SetBadge` drives the dock/taskbar badge.
- UI strings live in `plugin/locales/en.json` and `vi.json` (the host's `locales/<lang>.json` catalogs); `install.ps1` copies the whole `plugin/` folder including `locales/` and `lib/`. `I18n.Date(ts, "time")` formats the "Done at …" time. `vi.json` is the Vietnamese UI locale; repository docs and code comments are English.
- `install.ps1` uses ASCII only so Windows PowerShell 5.1 reads it correctly without a BOM. It validates the source tree, stages a copy of `plugin/`, swaps it into place (keeping a backup for rollback), and removes stale files from previous installs.
- The Home slot `home.main` sits in Home's session column (max ~720px) between the search box and the session list, so the Home card is designed as a compact list instead of a four-column board.
- `tsconfig.json` extends `@opencode/plugin/gui-experimental/tsconfig.json` and enables `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch` and `noImplicitReturns`.

## Status

- Version `1.9.0` (2027-01-01) — feature release. **Added:** queued cards can be moved up/down in the queue (`queueOrder`, `core.appendToQueue` / `core.moveQueuedTask`); a Settings modal in the board toolbar with **Auto-retry failed tasks** (Off / 1 / 2 / 3 retries, `prefs.autoRetryLimit`) and **Task timeout** (Off / 5 / 15 / 30 / 60 min, `prefs.timeoutMinutes`); failed tasks auto-requeue within the retry budget with a `Retrying task (N/limit)` toast and a retry count on the card; timed-out runs get `interrupt` and fail with `Timed out after N min.` so the project queue moves on. 14 new i18n keys (212 per catalog, en/vi parity), unit tests for the queue helpers and integration tests for reorder, auto-retry and timeout. Contract stays at `1.22`.
- Version `1.8.0` (2027-01-01) — feature release. **Added:** **Clear done** action in the Done column header (inline confirmation) that removes the done/failed tasks currently shown in that column and keeps their sessions; 7 new i18n keys (198 per catalog, en/vi parity) and an integration test. Contract stays at `1.22`.
- Version `1.7.2` (2027-01-01) — tech-debt cleanup release. **Fixed:** picking a project in the overlay now closes the modal (`chooseProject` clears `modal`), and opening compose (new/edit) clears any open modal. **Changed:** pure helpers moved to `plugin/lib/core.js` (loaded via `require("./lib/core.js")`; the runtime now needs `lib/` beside `init.ts`), unified path normalization for picker matching and queue overlap, a single `bump()`/`changed.Version()` signal, coalesced in-flight project/model loads with generation guards, `disposed` guards and `console.warn` logging on failure paths, unified `quickTaskAction`/`queueTask`, and compose labels + local-server search aliases moved into i18n (191 keys per catalog, en/vi parity). **Tooling:** `install.ps1` copies the whole `plugin/` folder dynamically and removes stale files; `scripts/lint.mjs`, `tests/` (`node --test`) and GitHub Actions CI added; `tsconfig.json` stricter. Contract stays at `1.22`.
- Verified with `npm run verify` (typecheck + lint + tests: unit tests for `plugin/lib/core.js` and the simulated host/server harness).
- Full history is in [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases): `v1.3.1`–`v1.7.2` were imported from the removed `CHANGELOG.md`, and later releases use clean versions `v<version>` published automatically when a push to `main` bumps the version.
