# WEGweiser

Internal web app of the Verwaltungsbeirat (advisory board) of a WEG (Wohnungseigentümergemeinschaft - homeowners' association). It brings tasks, appointments, meetings and long-term planning for the board and the property management into one place.

The app itself is not public. This repository is. Work happens through pull requests. The design and the plans are in `docs/superpowers/`; [AGENTS.md](AGENTS.md) holds the rules for coding agents and [docs/agents/tooling.md](docs/agents/tooling.md) the toolchain rules.

So far the repository holds only its tooling (plan 0). The Angular app and the NestJS API arrive with plan 1a, which also adds their commands, environment variables and deployment to this file.

## Requirements

- Node.js 26: the version comes from `engines.node` in `package.json` (there is no `.node-version`)
- pnpm 12: the version comes from `packageManager` in `package.json`
- [Vite+](https://viteplus.dev) with its CLI `vp`; it brings oxlint and oxfmt, so they are no dependencies of their own

## Local development

```sh
pnpm install
```

`pnpm install` also installs the Git hooks (`.vite-hooks/`) through `vp config`. The `pre-commit` hook runs `vp staged`, the `commit-msg` hook runs Commitlint, and the `pre-push` hook runs `pnpm exec changeset status --since=origin/main` and `pnpm cve`. The `pre-push` hook is skipped when `CI` is set: CI runs `pnpm cve` itself and has no changeset check.

Run these from the repository root:

| Task | Command |
| --- | --- |
| Format, lint and types | `pnpm check` (`vp check`; `vp check --fix` fixes what it can) |
| Unit tests | `pnpm test` (`vp test`) |
| Everything CI's `check` job runs, except the network and pull-request-only steps | `pnpm run ci` (always with `run`: `pnpm ci` without it is pnpm's built-in clean install) |
| Dependencies are all from `catalog:` | `pnpm check:catalog` |
| Spell check | `pnpm cspell` |
| Share new words between the editor and CI | `pnpm cspell:sync` |
| Dependency advisories | `pnpm cve` |
| Commit with czg | `pnpm commit` |
| Add a changeset | `pnpm changeset` (`pnpm changeset --empty` for a change without a user-facing effect) |
| Raise versions, used by the release workflow | `pnpm version-packages` |
| Tag the new versions, used by the release workflow | `pnpm release` |

A change is done when `vp check` reports 0 errors and 0 warnings and the tests pass.

Besides the workspace, TypeScript, Vite+ and editor files, the root holds only these tool configs: `commitlint.config.ts`, `sonar-project.properties`, `.cspell.json`, `.codebook.toml`. A tool config that can live in `.github/` or `.claude/` goes there (`renovate.json`, `SECURITY.md`, `CONTRIBUTING.md`, `CODEOWNERS`, the workflows). The toolchain rules for agents are in [docs/agents/tooling.md](docs/agents/tooling.md). Dependencies are declared as `catalog:`, and their versions live only in `pnpm-workspace.yaml`.

## Design tokens

Colors and sizes in the web app come only from the design tokens (`var(--…)`). The one exception is `apps/web/public/manifest.webmanifest`: a web app manifest cannot read CSS variables, so its `theme_color` and `background_color` repeat the light theme's `--brand` and `--bg` as hex values. Change them together with the tokens.

An inline script in `apps/web/src/index.html` sets `data-theme` and `data-textsize` on `<html>` before the first paint. The production build therefore loads the global stylesheet render-blocking (`inlineCritical: false` in `angular.json`): Angular's critical CSS inlining would keep only the rules that match the static page, so the dark theme and the large text size would arrive after the first paint.

## Spell check

Prose is checked in English and German, in CI and in the editor:

- **cspell** is the check. `pnpm cspell` runs in the CI `check` job and reads `.cspell.json`.
- **Codebook** is the editor integration. It reads `.codebook.toml`.
- Both files keep the same word list. When you add a word in either, run `pnpm cspell:sync` to merge the lists into both files. `pnpm cspell` fails when they differ. To remove a word, delete it from both files.

Fix a real typo instead of adding it to the list.

## CI

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`. A branch with a pull request is checked once, by the pull request run; a push run beside it would check the same commit twice. A branch without a pull request is not checked (the hooks are its check).

- `check`: `vp check --deny-warnings`, `vp test run`, `pnpm check:catalog`, `pnpm cspell`, `pnpm cve` (dependency advisories) and, on pull requests, Commitlint over all commits and over the pull request title (the squash commit on `main` takes the title). `pnpm run ci` runs the same checks locally, without `pnpm cve` and the pull-request-only steps.
- `sonar`: the SonarQube Cloud scan, on `main` and on pull requests from this repository (not from forks, they get no secrets). It needs the repository secret `SONAR_TOKEN`.

Plan 1a adds the jobs `test`, `build` and `e2e` and moves the scan into `test`, after the coverage report exists.

`voidzero-dev/setup-vp` sets up Vite+, Node (from `engines.node` in `package.json`) and pnpm (from `packageManager`), and installs the dependencies with `--frozen-lockfile`. A newer push cancels the running checks of the same pull request; on `main`, every commit keeps its run.

## Security scanning

Four services look at the code and the dependencies. None needs a secret except SonarQube Cloud.

- **cve-lite (`pnpm cve`):**
  - It checks `pnpm-lock.yaml` against OSV and the npm registry advisories and fails on `high` or `critical` (`cve-lite . --fail-on high --verbose`, cache in `.cache/cve-lite`).
  - It runs locally in the `pre-push` hook (skipped when `CI` is set) and in the CI `check` job.
  - It knows only OSV and npm advisories. Snyk uses its own database and can report more, so a clean `pnpm cve` does not mean a clean Snyk check.
  - Fix a finding by updating the dependency or, when the parent has no fix yet, with a scoped entry in `overrides` in `pnpm-workspace.yaml`.
- **SonarQube Cloud** analyzes in CI, not through Automatic Analysis (that cannot import coverage).
  - `sonar-project.properties` holds the organization `mheob`, the project key `mheob_wegweiser` and the paths. For now only `scripts/` is scanned; plan 1a extends the paths and adds the coverage report.
  - Setup by the owner: in SonarQube Cloud import `mheob/wegweiser` into the organization `mheob`, switch Automatic Analysis off in the project's administration (Analysis Method), create a token (My Account, Security) and add it as the repository secret `SONAR_TOKEN`. Optionally add the SonarQube Cloud check to the `main` ruleset as a required status check.
- **Snyk** checks the pull requests through its GitHub integration; there is no Snyk CLI or token in CI.
  - Setup by the owner: import the repository in Snyk. Its PR check then reports new vulnerabilities in the lockfile.
  - There is no `.snyk` file yet, because there is nothing to ignore. When a finding has no released fix, add a `.snyk` policy file next to the manifest Snyk tests (the root `.snyk` for the root `package.json`, `apps/web/.snyk` for `apps/web/package.json`, and so on). Ignore only such a finding, with a reason and an expiry date, so it gets reviewed again. Otherwise update the dependency. Start the file like this:

    ```yaml
    # Snyk (https://snyk.io) policy file
    # Ignores only for findings that no released version fixes. Each entry names the reason and
    # expires, so it gets reviewed again.
    version: v1.25.1
    ignore: {}
    patch: {}
    ```

- **Socket Security** comments on pull requests that add or change a dependency and warns about risky packages (install scripts, new maintainers, malware signals). It is a GitHub App and needs no secret.

GitHub secret scanning (with push protection) must be switched on in the repository settings.

## Releases

Versions, the changelog, git tags and GitHub Releases come from [Changesets](https://github.com/changesets/changesets) (`.changeset/`). Nothing is published to npm (`access: restricted`).

- **Changesets:** a pull request with a user-facing change carries a Markdown file in `.changeset/` (`pnpm changeset`) that names the bump (`patch`, `minor`, `major`) and the changelog text. Dependency updates and other changes without a user-facing effect need none; nothing in CI requires one.
- **Release pull request:** on every push to `main` that touches `.changeset/`, `apps/`, `pnpm-lock.yaml` or the workflow, `.github/workflows/release.yml` runs [`changesets/action`](https://github.com/changesets/action). With changesets present it opens or updates the pull request "chore(release): version packages". It runs `pnpm version-packages` (`changeset version`, which raises the versions, writes the changelogs through `@mheob/changeset-changelog` and deletes the used changesets).
- **Release:** merging that pull request leaves no changesets, so the next run executes `pnpm release` (`changeset git-tag`, a git tag per new version), pushes the tags and creates the GitHub Releases from the changelog entries.
- **The code owner's approval is the release gate.**
  - The release pull request is opened by the GitHub App `mheob-helper` (author `mheob-helper[bot]`), so it needs the approval of a code owner before Kodiak merges it. That approval is the deliberate release step. The app must not be on the bypass list of the `main` ruleset.
  - The branch ruleset for `main` must have "Require review from Code Owners" and either "Dismiss stale pull request approvals when new commits are pushed" or "Require approval of the most recent reviewable push", because Changesets keeps pushing to the open release pull request: an approval must not carry over to commits the owner has not seen.
  - The owner's own pull requests bypass the review (see "Contributing and merging"). That is why the release pull request must never be opened with the owner's token.
- **Release app:** the workflow creates a short-lived installation token of the GitHub App `mheob-helper` with [`actions/create-github-app-token`](https://github.com/actions/create-github-app-token), limited to `contents: write` and `pull-requests: write` and revoked when the job ends. A `GITHUB_TOKEN` would not trigger CI on the release pull request. Its commits and tags carry the app's bot user as Git identity.
  - Setup by the owner: install the app on the repository with the repository permissions Contents and Pull requests (read and write), then create (Settings, Secrets and variables, Actions) the variable `BOT_CLIENT_ID` (the app's client ID) and the secret `BOT_PRIVATE_KEY` (a private key of the app).
- The workflow's `GITHUB_TOKEN` is read-only (`permissions: contents: read`) like in every other workflow; only the app token writes. It is the only workflow with persisted checkout credentials (`changeset git-tag` checks existing tags with an authenticated `git ls-remote`); the job runs only on `main` (it refuses any other ref, also when started by hand), never code from pull requests.

## Supply-chain security

- **Pins:** GitHub Actions are pinned to the commit SHA of their release (`uses: owner/action@<sha> # vX.Y.Z`).
- **CI:** workflows run with a read-only token (`permissions: contents: read`) and `persist-credentials: false` on checkout, without `pull_request_target`. The release workflow is the documented exception for the credentials (see [Releases](#releases)).
- **Catalog:** every dependency is `catalog:` and its version lives only in `pnpm-workspace.yaml` (`catalogMode: strict`). `pnpm check:catalog` fails otherwise, in the hook and in CI. Always use the newest stable version; an older one needs a reason as a comment at its catalog entry.
- **pnpm (`pnpm-workspace.yaml`):**
  - It installs only versions that are at least a day old (`minimumReleaseAge`; `@mheob/*` is excluded).
  - It refuses versions published with less trust evidence than their predecessors (`trustPolicy: no-downgrade`).
  - It runs install scripts only for packages listed in `allowBuilds` (`strictDepBuilds`).
  - Transitive dependencies come from the registry only (`blockExoticSubdeps`).
  - CI installs with `pnpm install --frozen-lockfile` only.
  - Exceptions are listed in the file with their reasons.

### Keeping the pins current with Renovate

The [Renovate GitHub App](https://github.com/apps/renovate) must be installed for the repository. It reads `.github/renovate.json`, which extends `github>mheob/renovate-config`. Do not add a `renovate.json` at the root (the onboarding pull request creates one): Renovate reads it first and would ignore the rules in `.github/renovate.json`.

- That preset extends `config:best-practices`, which sets and updates the SHA pins of the actions. Its `security` preset puts updates of third-party actions (not `actions/*`, `github/*`, `pnpm/*` and a few other owners) behind approval in the Dependency Dashboard, holds npm releases for three days and raises fixes for OSV vulnerabilities.
- Renovate also updates the versions in the pnpm catalog and `packageManager`, and the Node range in `engines.node`. It proposes a new Node major once that release has reached LTS; the preset sets no cap.
- Schedule from the preset: one weekly window early on Monday (Europe/Berlin) for every update. Non-major updates are grouped into one pull request. Lock file maintenance runs on the first day of the month, after approval in the Dependency Dashboard.
- From plan 1a: `vite-plus`, its core (`@voidzero-dev/vite-plus-core`), `vitest` and `@vitest/coverage-v8` come together in one pull request, because the overrides in `pnpm-workspace.yaml` tie them to the versions that Vite+ bundles.
- `oxlint` and `oxfmt` get no updates of their own: they follow Vite+.

## Contributing and merging

- **Kodiak:**
  - [Kodiak](https://kodiakhq.com) merges a pull request as soon as all checks are green, without needing a label.
  - Its configuration is shared by all repositories and lives in `mheob/.github` (`.github/.kodiak.toml`); this repository has none of its own.
  - It squash-merges: the pull request's title and description become the commit message, then the branch is deleted.
  - So the title follows Conventional Commits, and closing keywords such as `Closes #123` belong in the pull request's description, not only in individual commits.
- **Issues first:** every pull request needs an issue, written in English, that exists before the pull request and that its description closes (see [CONTRIBUTING.md](.github/CONTRIBUTING.md#pull-requests)).
- **Private vulnerability reporting** must be switched on in the repository settings. Without it the Security tab offers no "Report a vulnerability" button, and `SECURITY.md` points nowhere.
- **Major updates:** Renovate labels them `major ⚠️`. Kodiak does not merge them; they are reviewed and merged by hand.
- **Code-owner review:**
  - Pull requests need the approval of a code owner (`.github/CODEOWNERS`), which matters above all for Renovate's.
  - This is a repository setting, not a file: a branch ruleset for `main` with "Require a pull request before merging", "Require review from Code Owners" and the CI jobs as "Required status checks".
  - GitHub does not let authors approve their own pull requests. The ruleset therefore lists the owner (the repository admin role) in its bypass list, so the owner can merge their own pull requests.

## Contributing

See [CONTRIBUTING.md](.github/CONTRIBUTING.md) for the workflow and [AGENTS.md](AGENTS.md) for the rules that coding agents and contributors follow.

## Security

Please report vulnerabilities privately, not in a public issue: see [SECURITY.md](.github/SECURITY.md).

## License

[MIT](LICENSE)
