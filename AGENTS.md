# Agent rules for opencode-kanban-plugin

Workspace-wide rules in `../../AGENTS.md` still apply; this file adds project-specific release rules.

## Release rule

- **Every push to `main` is one release.** Direct `git push` commits and merged pull requests both trigger `.github/workflows/release.yml`. Do not create, move, or reuse tags or GitHub Releases by hand, and do not add a separate tag-push step.
- The workflow tags the pushed commit `v<package.json version>-<7-char commit sha>` (for example `v1.7.2-5cc9465`), runs `npm ci && npm run verify`, and publishes the release with GitHub-generated notes (commits/PRs since the previous release) and GitHub's automatic Source code archives.
- Release notes live in GitHub Releases. Do not add a changelog file back to the repository.
- Keep the base version in sync across `package.json`, `plugin/package.json`, `plugin/plugin.toml` and `package-lock.json` (enforced by `npm test` and `npm run lint`). Bump it only when a new base version is intended, then commit and push as usual; the push still produces the release.
- A change is not finished until the push is on `main` and the Release workflow for that commit succeeds.
