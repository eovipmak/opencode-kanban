# Agent rules for opencode-kanban-plugin

Workspace-wide rules in `../../AGENTS.md` still apply; this file adds project-specific rules for this repository.

## Source structure and modularity

- `plugin/init.ts` is the CommonJS window entry. Keep it focused on state, main flow orchestration, host contributions and wiring; move pure/domain logic and large UI builders into focused modules under `plugin/lib/`.
- Each module must have one clear responsibility. Do not split meaningful code into tiny files with no reuse value; group related helpers (paths, text, models, tasks/queue lock, schema, settings, prefs, format, HTTP/session APIs, catalog, native pick, UI kit/surfaces) into coherent modules.
- Increase reuse: keep shared constants, schemas/limits, settings/prefs definitions, formatting, HTTP/RPC helpers, lock/queue rules and repeated UI primitives in one source of truth or shared helper/factory. Avoid copy-pasting clamp/normalize/format/HTTP/RPC/lock logic. Only abstract when it makes the code shorter or clearer, without redundant wrapper layers.

## Host runtime compatibility

- Module files under `plugin/lib/` loaded locally by `plugin/init.ts` must stay plain CommonJS JavaScript (no TypeScript syntax) because the OpenCode host loads local plugin modules relative to the entry with `require("./lib/...")`.
- Preserve the public export surface of `plugin/lib/core.js` and all host-facing exports, UI/i18n IDs, toast strings, event ordering and host contracts unless a change explicitly requires otherwise.
- When adding or removing runtime files, update the `$required` list in `install.ps1`, the project structure/runtime module lists in `README.md` and `README.vi.md`, and `scripts/lint.mjs` as needed.

## Behavior and code quality

- Refactors must not change behavior unintentionally. Read the tests before editing and keep existing tests green; if module layout moves code scanned by tests (for example i18n key scanning), update the tests without weakening their behavioral checks.
- Do not add unnecessary dependencies. The plugin has no runtime dependencies and no build step; keep dev dependencies minimal and justified.
- Comments must be short (1–2 lines) and explain **why**: host constraints, legacy data, edge cases, trade-offs or security/performance reasons. Remove comments that restate what the code does, narrate history, repeat a function/variable name or explain line by line.
- Do not leave temporary files, draft notes, debug output (`console.log`), generated artifacts or test junk in the repository. Use the OS temp directory for scratch work and clean it up.

## Verification

- Run the repository verify suite (`npm run verify`: typecheck + lint + test) before finishing. Fix issues until every check passes; do not consider a change complete while verify fails.
- A change is not finished until it is committed and pushed to `main`, and, when it bumped the version, the Release workflow for that commit succeeds.

## Documentation (bilingual, English default)

- English is the default documentation language, with a Vietnamese companion for every document:
  - `README.md` + `README.vi.md`
  - `docs/<name>.md` + `docs/<name>.vi.md`
  - `CONTRIBUTORS.md` + `CONTRIBUTORS.vi.md`
- Every pair starts with a language switcher near the top:
  - English: `**English** · [Tiếng Việt](<file>.vi.md)`
  - Vietnamese: `[English](<file>.md) · **Tiếng Việt**`
- Keep both versions in sync: version, promptVersion, project structure, links between docs, and the Contributing section in both READMEs. Translate fully while keeping code identifiers, APIs and technical terms unchanged.
- Use GitHub Flavored Markdown consistently: shields.io badges with `?style=flat-square`, GitHub alerts (`> [!IMPORTANT]`, `> [!NOTE]`, `> [!TIP]`), aligned tables (`:---`, `:---:`, `---:`), blank lines around headings/tables/code blocks, and `<details><summary>` for long reference sections such as host APIs.
- `npm run lint` verifies README version/promptVersion metadata (badge, bullet or table) in both languages and that each English–Vietnamese doc pair links to its counterpart.

## Release rule

- **A release happens when the version changes on `main`.** Every push to `main` (direct commit or merged pull request) triggers `.github/workflows/release.yml`, but it publishes a release only when `package.json` `version` differs from the previous `main` commit. Pushes without a version bump create no release.
- To release a meaningful update, bump the version together in `package.json`, `plugin/package.json`, `plugin/plugin.toml`, `package-lock.json` and both READMEs (version and promptVersion metadata; for example patch `1.7.3` for a small fix, minor `1.8.0` for a feature, major `2.0.0` for breaking changes), then commit and push to `main` (or merge the PR into `main`). Do not create, move, or reuse tags or GitHub Releases by hand.
- The workflow runs `npm ci && npm run verify` when releasing, tags the commit `v<version>` (for example `v1.8.0`), and publishes notes from the PRs/commits since the previous release plus GitHub's automatic Source code archives.
- Release notes live in GitHub Releases. Do not add a changelog file back to the repository.
