**English** · [Tiếng Việt](README.vi.md)

# OpenCode Kanban Plugin

[![Version](https://img.shields.io/badge/version-1.9.1-blue?style=flat-square)](https://github.com/eovipmak/opencode-kanban/releases)
[![Prompt version](https://img.shields.io/badge/promptVersion-1.9.1-purple?style=flat-square)](https://github.com/eovipmak/opencode-kanban/releases)
[![GUI contract](https://img.shields.io/badge/contract-1.22-brightgreen?style=flat-square)](docs/architecture.md#host-contract)
[![Capability](https://img.shields.io/badge/capability-server--write-orange?style=flat-square)](plugin/plugin.toml)
[![Node](https://img.shields.io/badge/node-%3E%3D22.18-5FA04E?style=flat-square)](https://nodejs.org/)
[![Locales](https://img.shields.io/badge/locales-en%20%7C%20vi-blueviolet?style=flat-square)](plugin/locales/en.json)

A GUI plugin for **OpenCode Desktop V2**: it adds a **fixed Kanban dialog** (opens fullscreen inside the OpenCode window, not a free-floating secondary window) and a compact **Kanban card on the Home page** for creating and running tasks by **project** (this machine or another SSH server), **model**, **effort (variant)** and **prompt**.

| Field | Value |
| :--- | :---: |
| Plugin id | `opencode-kanban` |
| Version | `1.9.1` |
| Prompt version | `1.9.1` |
| GUI contract | `1.22` (OpenCode Desktop 2.7.x) |
| Capability | `server-write` only |
| Runtime | TypeScript entry + plain CommonJS local modules, no build step |
| UI locales | `en`, `vi` (212 keys per catalog, parity) |

> [!IMPORTANT]
> The plugin only requires the `server-write` capability (create sessions, send prompts, stop sessions). The `windows` capability is no longer used.

> [!NOTE]
> Repository documentation and code comments are in English; each document has a Vietnamese companion (`README.vi.md`, `docs/*.vi.md`, `CONTRIBUTORS.vi.md`). `plugin/locales/vi.json` remains the Vietnamese UI locale (product localization).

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
  4. Flat project list, each row: 24px letter tile (host avatar tokens) + project name + server badge via `ui.badge` + path + checkmark if selected.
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
| :---: | :---: | :--- |
| `todo` | To do | Not started, or stopped / un-queued |
| `queued` | Queued | Queued waiting for the project to be free, no session yet |
| `doing` | In progress | Session created and prompt sent; being tracked |
| `done` | Done | Session ended with `outcome: succeeded`, or dragged manually |
| `failed` | Done (red text) | Session failed / did not start / prompt could not be sent |

## Installation

> [!TIP]
> The installer copies the whole `plugin/` folder and replaces the installed copy wholesale, so stale files from older versions are removed automatically.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

The script copies the whole `plugin/` folder (`plugin.toml`, `package.json`, `init.ts`, every `lib/*.js` module, `locales/` and anything else under `plugin/`) into `%USERPROFILE%\.config\opencode\plugins\opencode-kanban\`. It stages the copy and replaces the target folder wholesale, so files that no longer exist in the source are deleted instead of lingering.

Then in **OpenCode Desktop → Settings → Extensions → Plugins**: enable **Kanban** and approve the `server-write` capability (changing files will ask for confirmation again).

Uninstall: `.\install.ps1 -Uninstall`.

## Project structure

```text
opencode-kanban-plugin/
├── README.md                 # English README (default)
├── README.vi.md              # Vietnamese README
├── CONTRIBUTORS.md           # contributors, contributing guide and credits (English)
├── CONTRIBUTORS.vi.md        # contributors, contributing guide and credits (Vietnamese)
├── AGENTS.md                 # repository rules for agents (release, modules, docs, verification)
├── docs/
│   ├── architecture.md       # runtime architecture, host APIs and data flow (English)
│   ├── architecture.vi.md    # runtime architecture, host APIs and data flow (Vietnamese)
│   ├── development.md        # development, lint, CI and release rules (English)
│   └── development.vi.md     # development, lint, CI and release rules (Vietnamese)
├── .gitignore
├── package.json              # dev scripts (typecheck, lint, test, verify, install-plugin) + devDependencies
├── package-lock.json
├── tsconfig.json             # extends @opencode/plugin/gui-experimental/tsconfig.json (extra strictness flags)
├── install.ps1               # installs / uninstalls the whole plugin/ folder into ~/.config/opencode/plugins
├── scripts/
│   └── lint.mjs              # dependency-free static lint (markers, any, empty catch, i18n, versions, docs, runtime manifest)
├── tests/                    # node:test suites + simulated host/server harness (run with native TS stripping)
├── .github/
│   └── workflows/
│       ├── ci.yml            # CI: npm ci + npm run verify on ubuntu-latest with Node 26
│       └── release.yml       # Release: verify + GitHub Release v<version> when a push to main bumps the version
└── plugin/                   # runtime folder copied as a whole by install.ps1
    ├── plugin.toml           # GUI plugin manifest (id, contract 1.22, capabilities, stores)
    ├── package.json          # plugin package name: opencode-kanban
    ├── init.ts               # CommonJS window entry: state, handlers, contributions and wiring
    ├── lib/                  # plain CommonJS runtime modules loaded via require("./lib/*.js")
    │   ├── core.js           # compatibility facade aggregating pure helpers
    │   ├── paths.js          # path canonicalization, overlap lock helpers and /api/location parsing
    │   ├── text.js           # fold, initials, title derivation and preview truncation
    │   ├── models.js         # model/variant keys, normalization, snapshot and selection
    │   ├── tasks.js          # task ordering, queue helpers and queued start planning
    │   ├── schema.js         # shared constants, limits and timings
    │   ├── settings.js       # settings descriptors and option labels
    │   ├── prefs.js          # prefs defaults, normalization and save helpers
    │   ├── format.js         # HTTP error formatting and server state labels
    │   ├── http.js           # host Server transport wrapper and API URLs
    │   ├── session-api.js    # session create/prompt/interrupt/read endpoints
    │   ├── catalog-api.js    # project/location/model endpoints
    │   ├── catalog.js        # server/project/model cache, coalesced loads and generation guards
    │   ├── native-pick.js    # remote Layout.OpenProject draft-tab tracking controller
    │   ├── ui-kit.js         # shared typography, tiles and task display formatting
    │   ├── ui-home.js        # Home page Kanban card builders
    │   ├── ui-board.js       # fullscreen board builders
    │   ├── ui-compose.js     # task compose/edit screen builders
    │   └── ui-modals.js      # project/server/model/settings overlay builders
    └── locales/              # host I18n catalogs (212 keys each, en/vi parity)
        ├── en.json           # English UI
        └── vi.json           # Vietnamese UI (product localization)
```

## Architecture

`plugin/init.ts` is the CommonJS window entry (`plugin.defineWindow`, `require("@opencode/plugin")`, `require("@opencode/ui")`). It keeps state, orchestration and host wiring; pure helpers, HTTP/session APIs, catalog caching, native project picking and UI builders live in focused plain CommonJS modules under `plugin/lib/` so the host can load them with relative `require("./lib/...")` calls. See [docs/architecture.md](docs/architecture.md) for the full architecture reference.

<details>
<summary>Host APIs and services reference</summary>

| Area | Host APIs / services |
| :--- | :--- |
| Dialog & overlays | `ctx.AddDialog` (`board`, `fullscreen`), `Dialog.Open/Close/IsOpen`, `ui.dialogHeader`, `ui.listbox`, `ui.virtualList` |
| Home & titlebar | `ctx.AddSlot` (`home-kanban` at `home.main`), `ctx.AddTitlebarItem` (`toggle`), `ctx.AddCommand` (`open`, `new-task`) |
| Projects | `Servers.List/Changed/Health`, `Server.RequestAsync`, `Server.EncodeUri`, `Workspace.PickDirectoryAsync`, `Layout.OpenProject` |
| Sessions | `Sessions.Get/Changed/SetOwner/Routed`, `Tabs.List/Open/Close/Focus/Changed`, `App.RouteChanged` |
| Models | `Models.Get/Changed`, `/api/model`, `/api/model/default`, `/api/project`, `/api/location` |
| Notifications | `Toast.Show`, `Notifications.Notify`, `App.Announce`, `App.SetBadge` |
| State & i18n | `Store.Value` (`tasks`, `prefs`), `ctx.CreateSignal`, `ctx.CreateEditor`, `I18n.T/Date/Changed`, `locales/*.json` |
| System | `System.Now/RandomId`, `Server.CanWrite`, `Servers.Current`, `ctx.Disposing` |

Server API endpoints used: `GET /api/project`, `GET /api/location`, `GET /api/model`, `GET /api/model/default`, `POST /api/session`, `POST /api/session/{id}/prompt`, `GET /api/session/{id}` (only after a session stops), `POST /api/session/{id}/interrupt`. No calls to `/api/provider`, `/api/session/active` or `/api/fs/list`.

</details>

## Development

Requires Node `>= 22.18` (the project is developed on Node 26): tests run TypeScript files directly via Node's native type stripping with the built-in `node:test` runner — no build step and no extra dependencies.

> [!TIP]
> Run `npm run verify` before committing: it executes typecheck, lint and tests in the same order as CI.

```powershell
npm install
npm run typecheck
npm run lint
npm test
npm run verify         # typecheck + lint + test
npm run install-plugin
```

| Script | What it does |
| :--- | :--- |
| `npm run typecheck` | `tsc --noEmit -p tsconfig.json` over `plugin/**/*.ts` |
| `npm run lint` | `node scripts/lint.mjs`: static checks for markers, debug output, `any`, empty catch, hardcoded labels, locale parity, manifest versions, README `version`/`promptVersion`, bilingual links and runtime module manifest |
| `npm test` | `node --test tests`: unit tests for pure helpers and the simulated host/server integration harness |
| `npm run verify` | typecheck + lint + test (the same command CI runs) |
| `npm run install-plugin` | runs `install.ps1` to install the plugin into OpenCode Desktop |

See [docs/development.md](docs/development.md) for lint details, CI, the full release workflow and technical notes.

> [!IMPORTANT]
> **Release rule:** a release happens when the version changes on `main`. Bump `package.json`, `plugin/package.json`, `plugin/plugin.toml`, `package-lock.json` and both READMEs together, then commit and push to `main` (or merge the PR). Do not create tags or GitHub Releases by hand; `.github/workflows/release.yml` publishes `v<version>` when the version changes.

## Contributing

Contributions are welcome. See [CONTRIBUTORS.md](CONTRIBUTORS.md) for the contributor list, contribution workflow, development conventions and credits. Agent-facing rules live in [AGENTS.md](AGENTS.md).

## Status

- Version `1.9.1` (2027-01-02) — maintenance release. **Changed:** the runtime was split into focused plain CommonJS modules under `plugin/lib/` (paths, text, models, tasks/queue lock, schema, settings, prefs, format, HTTP/session/catalog APIs, catalog cache, native project picker and UI builders) while `plugin/init.ts` keeps state, main flow orchestration, contributions and wiring; shared settings/prefs/format/HTTP/UI helpers reduce duplication; `install.ps1` `$required`, both READMEs, `scripts/lint.mjs` and the i18n test scan were updated for the new runtime layout. **Docs:** bilingual English/Vietnamese README, architecture and development docs plus `CONTRIBUTORS.md`/`CONTRIBUTORS.vi.md`, and updated `AGENTS.md` rules; lint now checks README `version`/`promptVersion` metadata, bilingual doc links and the runtime module manifest. **Tests:** added unit tests for the extracted helper modules. No user-facing behavior change; contract stays at `1.22`.
- Version `1.9.0` (2027-01-01) — feature release. **Added:** queued cards can be moved up/down in the queue (`queueOrder`, `core.appendToQueue` / `core.moveQueuedTask`); a Settings modal in the board toolbar with **Auto-retry failed tasks** (Off / 1 / 2 / 3 retries, `prefs.autoRetryLimit`) and **Task timeout** (Off / 5 / 15 / 30 / 60 min, `prefs.timeoutMinutes`); failed tasks auto-requeue within the retry budget with a `Retrying task (N/limit)` toast and a retry count on the card; timed-out runs get `interrupt` and fail with `Timed out after N min.` so the project queue moves on. 14 new i18n keys (212 per catalog, en/vi parity), unit tests for the queue helpers and integration tests for reorder, auto-retry and timeout. Contract stays at `1.22`.
- Version `1.8.0` (2027-01-01) — feature release. **Added:** **Clear done** action in the Done column header (inline confirmation) that removes the done/failed tasks currently shown in that column and keeps their sessions; 7 new i18n keys (198 per catalog, en/vi parity) and an integration test. Contract stays at `1.22`.
- Version `1.7.2` (2027-01-01) — tech-debt cleanup release. **Fixed:** picking a project in the overlay now closes the modal (`chooseProject` clears `modal`), and opening compose (new/edit) clears any open modal. **Changed:** pure helpers moved to `plugin/lib/core.js` (loaded via `require("./lib/core.js")`; the runtime now needs `lib/` beside `init.ts`), unified path normalization for picker matching and queue overlap, a single `bump()`/`changed.Version()` signal, coalesced in-flight project/model loads with generation guards, `disposed` guards and `console.warn` logging on failure paths, unified `quickTaskAction`/`queueTask`, and compose labels + local-server search aliases moved into i18n (191 keys per catalog, en/vi parity). **Tooling:** `install.ps1` copies the whole `plugin/` folder dynamically and removes stale files; `scripts/lint.mjs`, `tests/` (`node --test`) and GitHub Actions CI added; `tsconfig.json` stricter. Contract stays at `1.22`.
- Verified with `npm run verify` (typecheck + lint + tests: unit tests for pure helpers and the simulated host/server harness).
- Full history is in [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases): `v1.3.1`–`v1.7.2` were imported from the removed `CHANGELOG.md`, and later releases use clean versions `v<version>` published automatically when a push to `main` bumps the version.
