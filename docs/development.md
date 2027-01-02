# Development

**English** · [Tiếng Việt](development.vi.md)

Requirements and workflows for contributing to the OpenCode Kanban plugin. See [CONTRIBUTORS.md](../CONTRIBUTORS.md) for people and credits, [architecture.md](architecture.md) for runtime design and [README.md](../README.md) for the plugin overview.

## Environment

- Node `>= 22.18` (the project is developed on Node 26).
- No build step: tests run TypeScript files directly via Node's native type stripping with the built-in `node:test` runner.
- No runtime dependencies. `@opencode/plugin@2.7.0` and `@opencode/ui` are provided by OpenCode Desktop at runtime; dev dependencies are limited to `@opencode/plugin` (types/tsconfig) and TypeScript.

## Commands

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
| `npm run lint` | `node scripts/lint.mjs`: dependency-free static lint |
| `npm test` | `node --test tests`: unit tests and simulated host/server integration tests |
| `npm run verify` | Runs typecheck, lint and tests in sequence (the same command CI runs) |
| `npm run install-plugin` | Runs `install.ps1` to copy `plugin/` into OpenCode Desktop's plugins folder |

> [!IMPORTANT]
> Run `npm run verify` before finishing any change. Lint reads package manifests, both READMEs, all bilingual doc pairs and the runtime module list, so documentation and manifest updates are verified together with code.

## Lint checks (`scripts/lint.mjs`)

`scripts/lint.mjs` is dependency-free and scans:

- **Plugin runtime files** (`plugin/**/*.ts` and `plugin/**/*.js`): forbidden markers `TODO`/`FIXME`/`HACK`/`XXX` in comments (whole-word marker detection so prose about the `todo` status is allowed), `debugger`, `console.log`, `@ts-ignore`/`@ts-expect-error`, `any` type annotations, empty `catch` blocks without a comment, and hardcoded compose labels (`Project`, `Model`, `Prompt`, `Effort`) instead of i18n keys.
- **Locales**: `plugin/locales/en.json` and `vi.json` must be valid JSON objects with identical key sets and counts.
- **Manifest versions**: `package.json`, `plugin/package.json`, `plugin/plugin.toml` and `package-lock.json` must share one version (the lock file is checked by `tests/version.test.ts`).
- **README metadata**: both `README.md` and `README.vi.md` must contain `version` and `promptVersion` metadata matching `package.json` version, accepted as shields.io badge, bullet or table row. Shields.io badges must use `?style=flat-square`.
- **Bilingual docs**: `README.md`, `CONTRIBUTORS.md` and every `docs/<name>.md` must have a `.vi.md` companion (and vice versa), and each file must show the language switcher near the top linking to its counterpart.
- **Runtime module manifest**: relative `require("./lib/...")` imports in `plugin/init.ts` must exist; `install.ps1` `$required` must list every `plugin/lib/*.js` file with no stale entries; both READMEs must document every runtime module file.

## Tests (`tests/`)

- `tests/core.test.ts`: unit tests for pure helpers in `plugin/lib/core.js` (paths, text, models, tasks/queue helpers).
- `tests/i18n.test.ts`: catalog parity, placeholder parity, every literal `tr()`/`t()` key and descriptor key (`helpKey`, `labelKey`, `hintKey`, `offKey`, `unitKey`) exists in both locales, and every catalog key is referenced by the plugin runtime.
- `tests/integration.test.ts`: loads the real `plugin/init.ts` against a simulated host/server harness and exercises dialog/slot/titlebar/command registration, project picking, queueing and auto-start, compose/save, model picker, Home slot, clear done, queue reorder, settings auto-retry and timeout, and dispose guards.
- `tests/version.test.ts`: manifest version/contract/capability/stores checks and ASCII-only validation for `install.ps1`.

## CI

`.github/workflows/ci.yml` runs `npm ci` and `npm run verify` on `ubuntu-latest` with Node 26 for every push and pull request.

## Release rule

- **A release happens when the version changes on `main`.** Every push to `main` (direct commit or merged pull request) triggers `.github/workflows/release.yml`, but it publishes a release only when `package.json` `version` differs from the previous `main` commit. Pushes without a version bump create no release.
- To release a meaningful update, bump the version together in `package.json`, `plugin/package.json`, `plugin/plugin.toml`, `package-lock.json` and both READMEs (version and promptVersion metadata), for example patch `1.7.3` for a small fix, minor `1.8.0` for a feature, major `2.0.0` for breaking changes. Then commit and push to `main` (or merge the PR into `main`).
- Do not create, move, or reuse tags or GitHub Releases by hand. The workflow runs `npm ci && npm run verify` when releasing, tags the commit `v<version>` (for example `v1.8.0`), and publishes notes from the PRs/commits since the previous release plus GitHub's automatic Source code archives.
- Release notes live in GitHub Releases. Do not add a changelog file back to the repository.
- The workflow uses `GITHUB_TOKEN` (`contents: write`, no personal token), `gh release create --notes-file`, lists commits since the previous release (first-parent; merged PRs appear too), keeps GitHub-generated PR notes when present, and ends with a full changelog compare link. Existing releases for the same version are skipped, so re-runs are safe.
- A change is not finished until it is pushed to `main` and, when it bumped the version, the Release workflow for that commit succeeds.
- The old `CHANGELOG.md` entries were imported into releases `v1.3.1`–`v1.7.2`; the file was removed and release notes now live in GitHub Releases. Full history is in [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases).

## Technical notes

- `@opencode/plugin@2.7.0` and `@opencode/ui` are provided by OpenCode Desktop at runtime; the plugin needs no bundle and has no runtime dependencies.
- The Kanban dialog is registered with `ctx.AddDialog({ id: "board", size: "fullscreen", radius: 12, render, onDismiss })`; the `title` passed to the host is only the accessible name ("Kanban" in both locales) — the visible header is drawn by the plugin with `ui.dialogHeader`. Because Esc/click-outside go through `onDismiss` while `Dialog.Close()` does not call `onDismiss`, the close button is drawn by the plugin (`hideClose: true` + `iconButton` calling `closeBoard()`) so `boardOpen` and the titlebar pill always stay in sync.
- `ui.field` defaults to 280px wide; fields that need full width must pass `w: "full"` (already applied to Prompt, Title and the picker search fields).
- `Layout.OpenProject` only runs in the window half and needs no extra capability; `server-write` is for creating sessions/prompts/interrupts. After calling `Layout.OpenProject`, Kanban closes (because `plugin.dialog` sits above the host's `dialog.remote_picker` overlay); when the native dialog finishes, the host registers the project, switches server and opens a new draft tab. The plugin snapshots the tab list (`id`, `kind`, `server`, `directory`, `active`) before opening, then in the `Tabs.Changed`/`App.RouteChanged`/`Servers.Changed` handlers looks for the new draft tab (or an existing draft tab that just changed server/directory): if it is a new tab it calls `Tabs.Close(id)` + `Tabs.Focus(previousActiveTab)`, stores the draft's `directory` as the chosen folder and calls `checkPendingPick()` **immediately** (no timer wait) to match `/api/project` and reopen Kanban; if there is no match yet it retries quickly (0.1s + 0.06s × attempt, up to 12 attempts ≈ 6 seconds). If no new draft tab is seen (in case signals arrive out of order), it falls back to matching a new project / increased `updatedAt`.
- The model list uses `ui.virtualList` (only builds visible rows) inside `ui.listbox`; `rowKey` is stable per model/provider-group key.
- `Toast.Show` replaces the old hand-drawn banner; `Notifications.Notify` + `App.Announce` handle system/accessibility notifications; `App.SetBadge` drives the dock/taskbar badge.
- UI strings live in `plugin/locales/en.json` and `vi.json` (the host's `locales/<lang>.json` catalogs); `install.ps1` copies the whole `plugin/` folder including `locales/` and `lib/`. `I18n.Date(ts, "time")` formats the "Done at …" time. `vi.json` is the Vietnamese UI locale; repository docs and code comments are English.
- `install.ps1` uses ASCII only so Windows PowerShell 5.1 reads it correctly without a BOM. It validates the source tree, stages a copy of `plugin/`, swaps it into place (keeping a backup for rollback), and removes stale files from previous installs. Its `$required` list must include every runtime module under `plugin/lib/`.
- The Home slot `home.main` sits in Home's session column (max ~720px) between the search box and the session list, so the Home card is designed as a compact list instead of a four-column board.
- `tsconfig.json` extends `@opencode/plugin/gui-experimental/tsconfig.json` and enables `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch` and `noImplicitReturns`.
- Runtime modules consumed by `plugin/init.ts` use relative `require("./lib/<file>.js")`; keep them plain CommonJS JavaScript without TypeScript syntax. Shared pure logic, settings descriptors and HTTP/session endpoint helpers are reused instead of duplicated in the entry.
