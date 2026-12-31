# Agent rules for opencode-kanban-plugin

Workspace-wide rules in `../../AGENTS.md` still apply; this file adds project-specific release rules.

## Release rule

- **A release happens when the version changes on `main`.** Every push to `main` (direct commit or merged pull request) triggers `.github/workflows/release.yml`, but it publishes a release only when `package.json` `version` differs from the previous `main` commit. Pushes without a version bump create no release.
- To release a meaningful update, bump the version together in `package.json`, `plugin/package.json`, `plugin/plugin.toml` and `package-lock.json` (for example patch `1.7.3` for a small fix, minor `1.8.0` for a feature, major `2.0.0` for breaking changes), then commit and push to `main` (or merge the PR into `main`). Do not create, move, or reuse tags or GitHub Releases by hand.
- The workflow runs `npm ci && npm run verify` when releasing, tags the commit `v<version>` (for example `v1.8.0`), and publishes notes from the PRs/commits since the previous release plus GitHub's automatic Source code archives.
- Release notes live in GitHub Releases. Do not add a changelog file back to the repository.
- A change is not finished until it is pushed to `main` and, when it bumped the version, the Release workflow for that commit succeeds.
