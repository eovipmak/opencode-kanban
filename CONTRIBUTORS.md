# Contributors

**English** · [Tiếng Việt](CONTRIBUTORS.vi.md)

Thanks to everyone who builds and maintains **OpenCode Kanban**.

## Contributors

| Contributor | Role |
| :--- | :--- |
| **eovipmak** | Author & maintainer |

Maintainer scope: plugin architecture, host integration, UI, i18n, tests, CI/release tooling and documentation.

## Contributing

1. **Read the rules** — start with [AGENTS.md](AGENTS.md). Code, comments, documentation and commit messages are written in English; README, CONTRIBUTORS and docs also have Vietnamese translations.
2. **Set up** — requires Node `>= 22.18`. Run `npm install`, then `npm run verify` (typecheck + lint + test) before committing or opening a pull request.
3. **Respect the plugin runtime** — runtime modules in `plugin/lib/` must stay plain CommonJS. When adding or removing runtime files, update `$required` in `install.ps1`, both README project-structure sections, and `scripts/lint.mjs` if needed.
4. **Keep contracts stable** — preserve public exports, UI/i18n IDs, toast strings and event ordering unless the change explicitly requires it.
5. **Keep docs bilingual** — `README.md`, `CONTRIBUTORS.md` and files under `docs/` are the English defaults; matching `*.vi.md` files hold the Vietnamese versions. Update both languages in the same change and run `npm run verify` so `scripts/lint.mjs` can check version, `promptVersion` and language-link sync.
6. **Verify** — run `npm run verify` (typecheck + lint + test) and make sure everything passes before opening a pull request against `main`.
7. **Commit** — use a clear English message (for example `refactor: split plugin modules and reuse shared helpers` or `docs: add bilingual docs and contributors`).
8. **Add yourself** — include your name in the contributors table above when making a recurring contribution.

> [!NOTE]
> Releases are automated from `main` when the version bumps; contributors do not create tags or GitHub Releases manually. See [docs/development.md](docs/development.md#release-rule) ([Tiếng Việt](docs/development.vi.md#quy-tắc-release)).

## Development conventions

- **Entry vs modules** — `plugin/init.ts` only orchestrates state, handlers, host contributions and wiring; pure logic, HTTP/session APIs, catalog caching, native project picking and UI builders live in focused modules under `plugin/lib/`.
- **Host runtime compatibility** — local modules loaded with relative `require("./lib/...")` remain plain CommonJS with no TypeScript syntax; `plugin/lib/core.js` keeps a stable export surface.
- **Reuse over copy-paste** — shared constants, settings descriptors, prefs normalization, formatting, paths, HTTP/session helpers and UI primitives live in one place.
- **Comments explain why** — keep comments short (1–2 lines) for host constraints, legacy data, edge cases, trade-offs or security/performance reasons; avoid restating what the code does.
- **No unnecessary dependencies** — the plugin has no runtime dependencies and no build step; dev tooling stays minimal (`@opencode/plugin`, TypeScript, Node built-ins).
- **Clean repository** — do not leave temporary files, debug output (`console.log`), draft notes or generated artifacts in the repository.
- **Verification** — `npm run verify` must pass before a change is considered complete.

## Credits

- **OpenCode Desktop** and the host packages `@opencode/plugin@2.7.0` and `@opencode/ui` for the GUI plugin runtime, components and host services.
- **TypeScript 7.1.2** for type checking and **Node.js** (`>= 22.18`, developed on Node 26) with the built-in `node:test` runner and native TypeScript type stripping.
- **shields.io** for README badges and **GitHub Actions** for CI and automated releases.
- Release history and notes are published on [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases).
