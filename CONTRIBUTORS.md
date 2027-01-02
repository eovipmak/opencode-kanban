**English** · [Tiếng Việt](CONTRIBUTORS.vi.md)

# Contributors

Thanks to everyone who builds and maintains OpenCode Kanban.

## People

| Name | Role | Scope |
| :--- | :---: | :--- |
| [eovipmak](https://github.com/eovipmak) | Author & Maintainer | Plugin architecture, host integration, UI, i18n, tests, CI/release tooling and documentation |

## How to contribute

1. Open an issue or start a discussion for bugs, feature ideas or design questions before large changes.
2. Create a focused branch from `main` and keep each change scoped to one concern.
3. Follow the project rules in [AGENTS.md](AGENTS.md) and the development guide in [docs/development.md](docs/development.md).
4. Keep behavior changes intentional and covered by tests; preserve host contracts, UI/i18n ids, toast strings and event ordering unless the change explicitly requires otherwise.
5. Keep runtime modules under `plugin/lib/` as plain CommonJS JavaScript and update `install.ps1`, both READMEs and `scripts/lint.mjs` when adding or removing runtime files.
6. Keep documentation bilingual: update the English file and its `.vi.md` companion together, with the language switcher at the top.
7. Run `npm run verify` (typecheck + lint + test) and make sure everything passes.
8. Commit with a clear English message (for example `refactor: split plugin modules and reuse shared helpers` or `docs: add bilingual docs and contributors`), then open a pull request against `main`.

> [!NOTE]
> Releases are automated from `main` when the version bumps; contributors do not create tags or GitHub Releases manually. See [docs/development.md](docs/development.md#release-rule).

## Development conventions

- **Entry vs modules**: `plugin/init.ts` only orchestrates state, handlers, host contributions and wiring; pure logic, HTTP/session APIs, catalog caching, native project picking and UI builders live in focused modules under `plugin/lib/`.
- **Host runtime compatibility**: local modules loaded with relative `require("./lib/...")` remain plain CommonJS with no TypeScript syntax; `plugin/lib/core.js` keeps a stable export surface.
- **Reuse over copy-paste**: shared constants, settings descriptors, prefs normalization, formatting, paths, HTTP/session helpers and UI primitives live in one place.
- **Comments explain why**: keep comments short (1–2 lines) for host constraints, legacy data, edge cases, trade-offs or security/performance reasons; avoid restating what the code does.
- **No unnecessary dependencies**: the plugin has no runtime dependencies and no build step; dev tooling stays minimal (`@opencode/plugin`, TypeScript, Node built-ins).
- **Clean repository**: do not leave temporary files, debug output (`console.log`), draft notes or generated artifacts in the repository.
- **Verification**: `npm run verify` must pass before a change is considered complete.

## Credits

- **OpenCode Desktop** and the host packages `@opencode/plugin@2.7.0` and `@opencode/ui` for the GUI plugin runtime, components and host services.
- **TypeScript 7.1.2** for type checking and **Node.js** (`>= 22.18`, developed on Node 26) with the built-in `node:test` runner and native TypeScript type stripping.
- **shields.io** for README badges and **GitHub Actions** for CI and automated releases.
- Release history and notes are published on [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases).
