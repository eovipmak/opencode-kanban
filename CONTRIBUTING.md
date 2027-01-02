# Contributing to OpenCode Kanban

**English** · [Tiếng Việt](CONTRIBUTING.vi.md)

Thanks for your interest in contributing. This plugin is maintained by one
person, so contributions of every size help: bug reports, feature ideas,
translations, documentation fixes, and code.

## Ways to contribute

- **Report a bug** or **request a feature** using the issue templates.
- **Pick up an issue** labelled
  [`good first issue`](https://github.com/eovipmak/opencode-kanban/labels/good%20first%20issue)
  or [`help wanted`](https://github.com/eovipmak/opencode-kanban/labels/help%20wanted).
  Please comment on the issue before starting so work is not duplicated.
- **Improve the docs** or **add a UI translation** under `plugin/locales/`.
- **Review pull requests** and test them in OpenCode Desktop.

You may also like the companion plugin
[Next Actions Suggestion](https://github.com/eovipmak/opencode-next-actions-suggestion).

## Development setup

Requires Node `>= 22.18`.

```bash
npm install
npm run verify   # typecheck + lint + test, the same checks CI runs
```

Install the plugin into OpenCode Desktop for manual testing:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

Then enable the plugin in **OpenCode Desktop → Settings → Extensions →
Plugins** and approve the `server-write` capability.

## Ground rules

- Read [AGENTS.md](AGENTS.md) before changing code; it holds the project
  rules for contributors.
- Runtime modules in `plugin/lib/` must stay plain CommonJS (no TypeScript
  syntax) because the OpenCode host loads them with relative `require()`.
- Keep public exports, UI/i18n IDs, and host contracts stable unless the
  change explicitly requires otherwise.
- When adding or removing runtime files, update the `$required` list in
  `install.ps1` and the project-structure sections in both READMEs.
- Do not add runtime dependencies; the plugin has none and no build step.
- Run `npm run verify` and make sure it passes before opening a pull request.

## Documentation and translations

English is the default documentation language, with a Vietnamese companion
(`*.vi.md`) for each document. If you can update both, great. If you only
write English, open the pull request anyway and note it in the description;
the maintainer will sync the Vietnamese version before merging. Please do
not let the translation requirement stop you from contributing.

## Pull requests

- Keep each pull request focused on one change.
- Use a clear English commit message, for example
  `feat: add task export` or `fix: keep queue order after reload`.
- Describe what changed, why, and how you tested it. For UI changes, include
  a screenshot or short recording if you can.
- Link the related issue with `Closes #<number>` when applicable.

## License

By contributing, you agree that your contributions will be licensed under
the [MIT License](LICENSE).
