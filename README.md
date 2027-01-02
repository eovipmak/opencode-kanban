# OpenCode Kanban Plugin

**English** · [Tiếng Việt](README.vi.md)

A GUI plugin for **OpenCode Desktop V2**: it adds a fixed fullscreen **Kanban dialog** and a compact **Kanban card on the Home page** for creating and running tasks by **project** (this machine or another SSH server), **model**, **effort (variant)** and **prompt**.

![Version](https://img.shields.io/badge/version-1.9.1-blue?style=flat-square)
![Prompt version](https://img.shields.io/badge/promptVersion-1.9.1-8b5cf6?style=flat-square)
![GUI contract](https://img.shields.io/badge/GUI%20contract-1.22-0ea5e9?style=flat-square)
![Capability](https://img.shields.io/badge/capability-server--write-orange?style=flat-square)
![Node](https://img.shields.io/badge/node-%E2%89%A522.18-339933?style=flat-square)
![Locales](https://img.shields.io/badge/locales-en%20%7C%20vi-10b981?style=flat-square)

> [!IMPORTANT]
> The plugin only requires the `server-write` capability (create sessions, send prompts, stop sessions). The `windows` capability is no longer used.

> [!NOTE]
> Repository documentation and comments are in English, with a Vietnamese companion for each document (`README.vi.md`, `docs/*.vi.md`, `CONTRIBUTORS.vi.md`). `plugin/locales/vi.json` is the Vietnamese UI locale.

| Field | Value |
| :--- | :--- |
| **Plugin id** | `opencode-kanban` |
| **Version** | `1.9.1` |
| **Prompt version** | `1.9.1` |
| **GUI contract** | `1.22` (OpenCode Desktop 2.7.x) |
| **Capability** | `server-write` only |
| **Runtime** | TypeScript entry + plain CommonJS local modules, no build step |
| **UI locales** | `en`, `vi` (212 keys per catalog, parity) |

## Features

### Kanban dialog and Home card

- **Entry points**: the **Kanban** titlebar button, the command palette (`Kanban: Open Kanban window`, `Kanban: Create new task`), the `/kanban` slash command and the Kanban card on Home.
- **Board**: four columns (To do → Queued → In progress → Done), search, project filter, settings and reload buttons, and a single **+ New task** button in the toolbar. Cards show title, prompt excerpt, project/server/model/effort meta, status and actions, with inline delete confirmation and **Clear done**.
- **Compose screen**: prompt field (`Ctrl/Cmd + Enter`), optional title, and project / model / effort pickers. Pickers are overlays inside the Kanban dialog; remote project folders use the host's native **Open project** dialog (`Layout.OpenProject`) and reopen Kanban afterward.
- **Home card** (`home.main` slot): up to 5 tasks with a quick action each, plus a link to the full board.
- **Design**: follows OpenCode Desktop's design system (host dialog, `ui.dialogHeader`, `ui.listbox`, `ui.virtualList`, avatar tiles and server indicators).
- **Notifications**: host toasts, dock/taskbar badge (`App.SetBadge`) and system notifications via `Notifications.Notify` + `App.Announce`.

### Per-project queue

- Each task runs in **its own session**; the plugin locks on **(server, project)** (normalized paths, including nested parent/child folders; case-insensitive only for Windows-style paths), so two agents never edit the same folder at once. Different servers stay parallel.
- A busy project sends the next task to **Queued** (no session yet), FIFO by default. Queued cards can be moved up/down (`queueOrder`), cancelled back to To do, or dragged between columns; the next task starts automatically when the previous finishes, stops or is deleted.
- Deleting a running task sends `interrupt` first; a task whose server is not ready waits in the queue and starts when the server becomes ready.

### Task features

- **Multi-server**: tasks store `server` (`local` or `ssh:<id>…`); every session API call passes `options.server`, and pickers load projects from every ready server.
- **Running**: `POST /api/session` then `POST /api/session/{id}/prompt`; the session is labeled with the `Kanban` badge.
- **Effort**: taken from the model's variants, stored on the task, and remembered per model.
- **Tracking**: host `Sessions.Get()` + `Sessions.Changed`; one final `GET /api/session/{id}` after stop, with a sparse reconciliation fallback. Tasks move to Done/Failed automatically.
- **Auto-retry**: failed tasks re-queue up to the limit from Settings (Off / 1 / 2 / 3) with a retry count; the streak resets on success, stop or manual run.
- **Timeout**: a run exceeding the configured limit (Off / 5 / 15 / 30 / 60 min) is interrupted and marked failed, letting the queue advance.
- **Card actions**: Run / Run again, Stop, Open session, Edit, Delete, Cancel queue, queue move up/down, drag and drop.
- **Storage**: `tasks` and `prefs` stores shared across windows; legacy entries without a server default to `local`.

### Task statuses

| `status` | Column shown | Meaning |
| :---: | :---: | :--- |
| `todo` | To do | Not started, or stopped / un-queued |
| `queued` | Queued | Waiting for the project to be free, no session yet |
| `doing` | In progress | Session created and prompt sent; being tracked |
| `done` | Done | Session ended with `outcome: succeeded`, or dragged manually |
| `failed` | Done (red text) | Session failed / did not start / prompt could not be sent |

## Installation

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

The installer stages and replaces the whole `plugin/` folder into `%USERPROFILE%\.config\opencode\plugins\opencode-kanban\`, so stale files are removed automatically. Then in **OpenCode Desktop → Settings → Extensions → Plugins**, enable **Kanban** and approve the `server-write` capability (approval is required again when plugin files change). Uninstall with `.\install.ps1 -Uninstall`.

## Project structure

```text
opencode-kanban-plugin/
├── README.md / README.vi.md
├── CONTRIBUTORS.md / CONTRIBUTORS.vi.md
├── AGENTS.md
├── docs/architecture.md / architecture.vi.md
├── docs/development.md / development.vi.md
├── package.json / package-lock.json / tsconfig.json
├── install.ps1
├── scripts/lint.mjs
├── tests/
├── .github/workflows/ci.yml / release.yml
└── plugin/
    ├── plugin.toml           # GUI plugin manifest (id, contract 1.22, capabilities, stores)
    ├── package.json
    ├── init.ts               # CommonJS window entry: state, handlers, contributions, wiring
    ├── lib/
    │   ├── core.js, paths.js, text.js, models.js, tasks.js
    │   ├── schema.js, settings.js, prefs.js, format.js, http.js
    │   ├── session-api.js, catalog-api.js, catalog.js, native-pick.js
    │   └── ui-kit.js, ui-home.js, ui-board.js, ui-compose.js, ui-modals.js
    └── locales/en.json, locales/vi.json
```

`plugin/lib/*.js` modules are plain CommonJS because the host loads local modules with `require("./lib/...")`. See [docs/architecture.md](docs/architecture.md) ([Tiếng Việt](docs/architecture.vi.md)) for the runtime architecture, host APIs and data flow.

## Development

Requires Node `>= 22.18` (developed on Node 26): TypeScript runs via Node's native type stripping with the built-in `node:test` runner — no build step and no extra dependencies.

```powershell
npm install
npm run typecheck
npm run lint
npm test
npm run verify         # typecheck + lint + test (same as CI)
npm run install-plugin
```

> [!TIP]
> Run `npm run verify` before committing. See [docs/development.md](docs/development.md) ([Tiếng Việt](docs/development.vi.md)) for lint, CI, release workflow and technical notes.

> [!IMPORTANT]
> **Release rule:** a release happens when the version changes on `main`. Bump `package.json`, `plugin/package.json`, `plugin/plugin.toml`, `package-lock.json` and both READMEs together, then commit and push to `main`. Do not create tags or GitHub Releases by hand; `.github/workflows/release.yml` publishes `v<version>` when the version changes.

## Contributing

Contributions are welcome. See [CONTRIBUTORS.md](CONTRIBUTORS.md) ([Tiếng Việt](CONTRIBUTORS.vi.md)) for contributors, workflow, conventions and credits. Agent rules live in [AGENTS.md](AGENTS.md).

## Status

Current version: `1.9.1` — maintenance release that split the runtime into focused CommonJS modules under `plugin/lib/`, added bilingual docs, contributor docs, lint checks and helper tests, with no user-facing behavior change; contract stays `1.22`. Verified with `npm run verify`.

Release history is in [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases).
