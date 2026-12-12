# Contributing to WEGweiser

Thank you for helping. This guide covers the workflow; the [README](../README.md) has setup and operations, and [AGENTS.md](../AGENTS.md) holds the full rules for code (agents and humans alike); the toolchain, commit and docs rules are in [docs/agents/tooling.md](../docs/agents/tooling.md).

## Prerequisites

- Node.js 26 (`engines.node` in `package.json`)
- pnpm 12 (`packageManager` in `package.json`)
- [Vite+](https://viteplus.dev) with its CLI `vp`

## Setup

```sh
pnpm install
```

`pnpm install` also installs the Git hooks. See the [README](../README.md#local-development) for the commands. The app and the API arrive with plan 1a; until then the repository holds only its tooling and the docs in `docs/superpowers/`.

## Development workflow

1. Find or open the issue for the work (in English), then create a branch from `main` (`feat/…`, `fix/…`, `docs/…`, `chore/…`). `main` accepts no direct pushes.
2. Write the failing test first, then the code.
3. Run `pnpm run ci` (format, lint and types with 0 errors and 0 warnings, catalog, spelling, tests). After a dependency change also run `pnpm check:catalog` and `pnpm cve` (dependency advisories; the `pre-push` hook and CI run it too). After editing prose run `pnpm cspell`.
4. For a user-facing change, add a changeset: `pnpm changeset`, choose the bump (`patch` for a fix, `minor` for a feature, `major` for a breaking change) and write the changelog text in English. Commit the file in `.changeset/` with the change. Docs, tests, CI and dependency updates need none; for them `pnpm changeset --empty` satisfies the `pre-push` hook.
5. Commit with `pnpm commit` and open a pull request.

Test data is always invented: made-up names, addresses at `example.org` (or a `.test` or `.example` domain), invented amounts. The repository is public: never commit real names of owners, residents or property management staff, and never commit secrets.

Everything that is code is English. User-facing text is German (see [AGENTS.md](../AGENTS.md)). Dependencies are `"catalog:"` in `package.json`, and versions live only in `pnpm-workspace.yaml`.

## Commit style

Run `pnpm commit` (czg) for a Conventional Commit. The `commit-msg` hook checks it with Commitlint (`@mheob/commitlint-config`):

- lowercase type, optional scope
- description at most 50 characters, starting lowercase, no period at the end
- header at most 72 characters

Example: `feat(tasks): add a due date`.

The `pre-commit` hook runs `vp staged`, which fixes and checks the staged files. The `pre-push` hook runs `pnpm exec changeset status --since=origin/main` (it refuses a push of changed packages without a changeset) and `pnpm cve` (it refuses a push while the lockfile has a high or critical advisory); both are skipped in CI. CI runs the same checks except the changeset check, and Commitlint over every commit and the title of a pull request, so skipping a hook does not get a commit past it.

Releases are automatic: after a merge to `main`, the Release workflow opens a pull request "chore(release): version packages" that raises the versions and writes the changelogs. The code owner's approval of that pull request is the release step. Do not edit a version or a changelog by hand. See the [README](../README.md#releases).

## Pull requests

- Every pull request needs an issue that exists before it. If there is none, open it first, in English; if you are unsure whether one is needed, ask the maintainer.
- Give issues and pull requests the labels that fit them. `gh label list` shows the set.
- The PR title follows Conventional Commits. [Kodiak](https://kodiakhq.com) squash-merges with the PR title and description as the commit message, so put closing keywords such as `Closes #123` in the description.
- CI (`.github/workflows/ci.yml`) runs `check` and `sonar`. All must pass.
- SonarQube Cloud (quality gate), Snyk (dependency check) and Socket Security (dependency risk) comment on the pull request. Fix what they report in the code or the dependency. If a Snyk finding has no fixed version, add it to a `.snyk` file next to the manifest it was found in, with a reason and an expiry date (see the [README](../README.md#security-scanning)); a Sonar finding that is a false positive is marked as such in SonarQube Cloud with a short reason, not silenced in the code.
- A code owner (`.github/CODEOWNERS`) must approve.
- Major dependency updates carry the label `major ⚠️`. Kodiak does not merge them; they are reviewed and merged by hand.

## Reporting a vulnerability

Do not open a public issue. Use GitHub's private vulnerability reporting, see [SECURITY.md](SECURITY.md).

## Keeping the docs current

A change to commands, setup, conventions, architecture or operations updates `README.md`, `AGENTS.md`, `docs/agents/` and this file in the same pull request; the rule is in [docs/agents/tooling.md](../docs/agents/tooling.md#keeping-the-docs-current). The spec and the plans are in `docs/superpowers/`.
