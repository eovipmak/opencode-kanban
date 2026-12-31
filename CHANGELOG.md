# Changelog

All notable changes to the OpenCode Kanban plugin are documented here, newest first.

## [1.7.2] - 2027-01-01

Tech-debt cleanup release: pure helpers move to `plugin/lib/core.js`, duplicated state and logic are removed, async lifecycles are hardened, and lint, tests and CI are added. The plugin contract stays at `1.22`, and the runtime folder now ships `lib/` next to `init.ts`.

### Fixed

- Choosing a project in the picker overlay now closes the modal (`chooseProject` sets `modal = ""`).
- Opening the compose screen (new or edit task) clears any modal that is still open.
- The plugin entry uses the CommonJS style of OpenCode's built-in GUI plugins (`require("@opencode/plugin")`, `require("@opencode/ui")`, `module.exports = plugin.defineWindow(...)`) and loads pure helpers from a plain JavaScript local module (`plugin/lib/core.js` via `require("./lib/core.js")`), so it does not depend on the host transpiling a TypeScript local module.
- All editor versions (`titleEditor.Version()`, `promptEditor.Version()`, search editors) are included in the window memo version, as the host contract requires for text fields inside a memoized subtree.
- Async work, toasts, badge updates, reconciliation and queue processing check a `disposed` guard so nothing touches the host after the plugin is torn down.
- Host calls (`Dialog.Open`/`Close`/`IsOpen`, `Tabs.Open`) are wrapped in `try`/`catch`, so a host failure cannot break rendering or task actions.
- Silent `catch` blocks now log through `console.warn`; only the intentional JSON parse catch in `errorText` stays silent (with an explanatory comment).
- Hardcoded compose labels ("Prompt", "Project", "Model", "Effort") and the local-server search aliases now come from the i18n catalogs (keys `compose.promptLabel`, `compose.projectLabel`, `compose.modelLabel`, `compose.effortLabel`, `server.localSearchExtra`).

### Changed

- Extracted pure helpers into `plugin/lib/core.js` (a plain JavaScript CommonJS local module loaded from `plugin/init.ts` via `require("./lib/core.js") as CoreLib`):
  - paths: unified normalization with `canonicalPath`, `samePath`, `pathsOverlap`, `leafName`, `parseApiLocation`, used for picker matching, local project add and queue overlap (nested directories included; case-insensitive only for Windows-style paths);
  - text: `fold`, `initialOf`, `deriveTitle`, `previewText`;
  - models: `modelKeyOf`, `projectKeyOf`, `modelCacheKey`, `variantLabel`, `snapshotModel` (renamed from `stripModel`), `normalizeModels`;
  - tasks: `hasBusyConflict`, `compareTasksInColumn`, `homeTaskOrder`.
- Replaced the redundant `catalogVersion`/`formVersion` counters with a single `bump()` and `changed.Version()`.
- Removed the unused `boardDirectory` state; the Home context (`homeDirectory`/`homeServer`) is now updated in the Home slot render callback instead of being mutated inside `renderKanban`.
- In-flight project/model loads are coalesced through `projectsPromises`/`modelsPromises` when `force` is false; generation counters (`projectLoadGeneration`/`modelLoadGeneration`) drop late responses from older requests, and `force = true` always starts a fresh request.
- Unified duplicate task quick-action logic into `quickTaskAction` and queue transitions into `queueTask`; simplified the duplicated filtered/unfiltered loop in the project picker modal.
- Moved magic timings into named constants (`SESSION_START_GRACE_MS`, `PICK_*`, `RECONCILE_*`).
- i18n catalogs now have 191 keys each with en/vi parity (identical key sets). UI labels go through `tr(...)` except the brand name "Kanban" and the command group "Kanban".
- Project documentation and code comments are in English; `plugin/locales/vi.json` remains the Vietnamese UI locale.

### Added

- `plugin/lib/core.js`: dependency-free pure helper module shared by the runtime and the tests.
- `scripts/lint.mjs`: dependency-free static lint covering forbidden markers, `@ts-ignore`/`@ts-expect-error`, empty catch blocks, `any` type annotations, hardcoded UI labels, locale JSON validity and key parity, and version sync across `package.json`, `plugin/package.json` and `plugin/plugin.toml`.
- `tests/`: `node:test` suites using Node's native TypeScript type stripping (no build step), including a simulated host/server harness.
- Root npm scripts `lint`, `test` and `verify` (`typecheck && lint && test`), plus `"engines": { "node": ">=22.18" }`.
- GitHub Actions CI (`.github/workflows/ci.yml`): `npm ci` + `npm run verify` on `ubuntu-latest` with Node 26.
- `CHANGELOG.md`.

### Tooling

- Version bumped to `1.7.2` in `package.json`, `plugin/package.json` and `plugin/plugin.toml`; contract stays `1.22`.
- `install.ps1` now copies the whole `plugin/` folder dynamically (including `lib/` and `locales/`) through a staging folder and swaps it into place, so stale files from older installs (such as `init.js` or files dropped from `lib/`/`locales/`) never linger. Still ASCII-only for Windows PowerShell 5.1.
- `tsconfig.json` enables `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch` and `noImplicitReturns`.
- `plugin/plugin.toml` description translated to English.

## [1.7.1] - 2027-01-01

- Handle the side effect of `Layout.OpenProject`: when a folder is picked on a remote server, the host switches server and opens a draft "new session" tab. The plugin detects the new draft tab via `Tabs.Changed`/`Tabs.List()`, closes it with `Tabs.Close`, restores the previously active tab with `Tabs.Focus`, and reopens the Kanban dialog right away (0.4 s delay removed; fast retries up to about 6 s) on the compose screen or project filter for the selected project.
- If the user was already on a draft tab that the host changes in place, the plugin leaves that tab open and still captures the selected directory.
- Cancelling the native Open project dialog leaves Kanban closed; reopening it from the titlebar or Home clears the pending pick state.
- Verified with `npm run typecheck` and the simulated host/server harness (23/23 checks passing).

## [1.7.0] - 2026-12-31

- Kanban moved from a separate plugin window (`AddWindow` + `windows` capability) to a fixed fullscreen host dialog (`AddDialog`, `onDismiss`, its own close button kept in sync with `boardOpen`, `ui.dialogHeader`, titlebar pill reflecting dialog state).
- Adding a project on a remote server now uses OpenCode's native "Open project" dialog (`Layout.OpenProject`) instead of the custom folder picker; removed the self-drawn picker UI and `/api/fs/list` calls.
- Local add-project still uses `Workspace.PickDirectoryAsync` → `GET /api/location` → re-read `/api/project` while the Kanban dialog stays open.
- Verified with `npm run typecheck`, i18n catalog checks and the simulated host/server harness (fullscreen `AddDialog` with no `AddWindow`, close button/Esc synced with the titlebar pill, `Layout.OpenProject` for SSH, automatic reopen on compose/filter for the chosen project, local add via `Workspace.PickDirectoryAsync`, sessions through `Sessions`, `Models.Get`, `ui.virtualList`, toast, badge, en↔vi i18n and Linux/Windows path case-sensitivity).

## [1.6.0] - 2026-12-31

- Switched to OpenCode built-ins: `Sessions.Get`/`Sessions.Changed` (dropped `/api/session/active` polling), `Models.Get` + `Models.Changed` (dropped `/api/provider`), `System.RandomId`/`Now`, `Server.EncodeUri`, `I18n.T`/`Date` with `locales/en.json` + `locales/vi.json`, `Toast.Show` (dropped the self-drawn banner), `App.SetBadge` + `App.Announce`, `ui.dialogHeader`, `ui.badge`, `ui.divider`, `ui.serverIndicator` + `Servers.Health`, avatar tokens, `ui.virtualList`, `Menu.OpenAsync`.
- Removed `prefs.recentProjects`, `prefs.addedProjects` and `reconcileAddedProjects()`; fixed path matching to be case-insensitive only for Windows-style paths.

## [1.5.0] - 2026-12-31

- Added projects the OpenCode way: the local server uses `Workspace.PickDirectoryAsync`; remote servers used a modal modeled after the host's `remote_picker` (replaced in 1.7.0 by `Layout.OpenProject`).

## [1.4.0] - 2026-12-31

- Removed duplicate create-task buttons; multi-server project selection through an overlay modal; manual add-project through `prefs.addedProjects` (removed in 1.6.0).

## [1.3.1] - 2026-12-31

- Full UI redesign following the OpenCode Desktop design system (typography, surfaces, dividers, buttons, selectable rows, avatar tiles, badges, virtualized model list).
- Verified directly in OpenCode Desktop 2.7.0: empty board, compose screen, project picker with search, model picker with search and provider grouping, effort selection, create & run with a free model, inline delete confirmation, and the Home Kanban card.
