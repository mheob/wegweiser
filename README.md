# WEGweiser

Internal web app of the Verwaltungsbeirat (advisory board) of a WEG (Wohnungseigentümergemeinschaft - homeowners' association). It brings tasks, appointments, meetings and long-term planning for the board and the property management into one place.

The design is the [spec](docs/superpowers/specs/2026-12-01-wegweiser-design.md); the plans are next to it in `docs/superpowers/`. The app itself is not public. This repository is. Work happens through pull requests. [AGENTS.md](AGENTS.md) holds the rules for coding agents and [docs/agents/tooling.md](docs/agents/tooling.md) the toolchain rules.

The pnpm workspace holds the Angular app (`apps/web`), the NestJS API (`apps/api`, every route under `/api`), the Zod schemas that both use as the API contract (`packages/shared`), the design tooling (`tools`) and the end-to-end tests (`e2e`). On Vercel the API runs as one function and Vercel's CDN serves the web app from the same origin; the Docker image serves both from one Node process.

## Requirements

- Node.js 26: the version comes from `engines.node` in `package.json` (there is no `.node-version`)
- pnpm 12: the version comes from `packageManager` in `package.json`
- [Vite+](https://viteplus.dev) with its CLI `vp`; it brings oxlint and oxfmt, so they are no dependencies of their own
- Docker with Compose: the local database and the end-to-end tests, which run against the Docker image

## Local development

```sh
pnpm install
pnpm run gen
cp .env.example .env
docker compose up -d db
```

- `pnpm install` also installs the Git hooks (`.vite-hooks/`) through `vp config`. The `pre-commit` hook runs `vp staged`, the `commit-msg` hook runs Commitlint, and the `pre-push` hook runs `pnpm exec changeset status --since=origin/main` and `pnpm cve`. The `pre-push` hook is skipped when `CI` is set: CI runs `pnpm cve` itself and has no changeset check.
- `pnpm run gen` writes the generated, git-ignored files: `apps/api/src/version.ts` (the version `/api/health` reports) and the app icons in `apps/web/public/app-icons/`. Type checks and tests need them, so run it once after a fresh checkout. The apps' `build` and `test` scripts, the API's `dev` and the web app's `start` run it themselves.
- `.env` holds the local values (see [Environment variables](#environment-variables)).
- `docker compose up -d db` starts only the local Postgres 18 on port 5432, in the background. Without `-d` it holds the terminal; `docker compose stop db` stops it again. `compose.yaml` holds throwaway credentials for it, no secrets.

Build `@wegweiser/shared` once, and again after changing it. The API's `dev` and `start` run Node against `dist/` (`dev` rebuilds it), where `@wegweiser/shared` resolves to its `dist/` too:

```sh
pnpm --filter @wegweiser/shared build
```

Then start the API and the web app, each in its own terminal:

```sh
pnpm --filter @wegweiser/api dev
pnpm --filter @wegweiser/web start
```

- The API's `dev` loads `.env`, rebuilds on every change and listens on port 3000. Its `start` runs `node dist/main.js` without loading `.env`: set the variables in the shell first.
- `pnpm --filter @wegweiser/web start` serves the app on <http://localhost:4200> and forwards `/api` to the API (`apps/web/proxy.conf.json`).
- `node tools/src/sync-design.ts` copies the design system (tokens, components, fonts, logos, icons) from the git-ignored `design/` folder into `apps/web`. Run it only when the design system changes.

Run these from the repository root:

| Task | Command |
| --- | --- |
| Generated files (version, app icons) | `pnpm run gen` |
| Format, lint and types | `pnpm check` (`vp check`; `vp check --fix` fixes what it can) |
| Unit tests: scripts, shared, tools and API | `pnpm test` (`vp test`) |
| Web unit tests | `pnpm --filter @wegweiser/web test` (`ng test`) |
| Component tests: every story in light and dark | `pnpm --filter @wegweiser/web run test:stories` |
| Storybook in the browser | `pnpm --filter @wegweiser/web run storybook` |
| End-to-end tests against the Docker image | `pnpm --filter @wegweiser/e2e run test:e2e` |
| Build shared, the web app and the API | `pnpm run build` |
| Everything the CI jobs run, except the network and pull-request-only steps | `pnpm run ci` (always with `run`: `pnpm ci` without it is pnpm's built-in clean install) |
| Dependencies are all from `catalog:` | `pnpm check:catalog` |
| `vite`, `vitest` and `@vitest/*` match Vite+ | `pnpm check:vite-plus` |
| Design token rule for the app's CSS | `pnpm lint:css` |
| Angular templates | `pnpm --filter @wegweiser/web run lint:templates` |
| Spell check | `pnpm cspell` |
| Share new words between the editor and CI | `pnpm cspell:sync` |
| Migration from a schema change | `pnpm --filter @wegweiser/api run db:generate` |
| Dependency advisories | `pnpm cve` |
| Commit with czg | `pnpm commit` |
| Add a changeset | `pnpm changeset` (`pnpm changeset --empty` for a change without a user-facing effect) |
| Raise versions, used by the release workflow | `pnpm version-packages` |
| Tag the new versions, used by the release workflow | `pnpm release` |

`pnpm run ci` runs, in this order: `gen`, `vp check --deny-warnings`, `check:catalog`, `check:vite-plus`, `cspell`, `lint:css`, the web `lint:templates`, `vp test run`, the web `test`, `build`, the web `test:stories` and `test:e2e`. It needs Docker running, the ports 5432 and 8080 free and Playwright's Chromium (`pnpm --filter @wegweiser/web exec playwright install chromium`, once per Playwright version). Afterwards `docker compose down -v` removes the stopped test stack.

A change is done when `vp check` reports 0 errors and 0 warnings and the tests pass.

Besides the workspace, TypeScript, Vite+ and editor files, the root holds only these tool configs: `commitlint.config.ts`, `sonar-project.properties`, `.cspell.json`, `.codebook.toml`. A tool config that can live in `.github/` or `.claude/` goes there (`renovate.json`, `SECURITY.md`, `CONTRIBUTING.md`, `CODEOWNERS`, the workflows). The toolchain rules for agents are in [docs/agents/tooling.md](docs/agents/tooling.md). Dependencies are declared as `catalog:`, and their versions live only in `pnpm-workspace.yaml`. The one exception is `deploy-tools/`, the Vercel CLI as a pnpm project of its own outside the workspace (see [Vercel](#vercel)).

### Environment variables

`.env.example` lists them; copy it to `.env` (git-ignored) for local development. The running API reads them only through `readConfig` (`apps/api/src/config.ts`); `APP_VERSION` is an input of the build.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Postgres connection URL, required. Locally the database of `compose.yaml`; on Vercel the pooled Neon URL, which the Neon integration sets. |
| `WEG_ADDRESS` | Street address of the WEG, required, not empty. The API serves it at `GET /api/identity`; the app shows it in the side navigation and the footer. |
| `WEG_CONTACT_EMAIL` | Contact e-mail address of the Verwaltungsbeirat, required, must be a valid address. Shown in the footer. |
| `WEG_LOGO_ALT` | Alt text of the WEG logo, required, not empty. |
| `PORT` | Port the API listens on. Default 3000, 8080 in the Docker image. |
| `WEB_DIST_DIR` | Folder with the web build that the API serves itself, as in the Docker image (`/app/web`). Unset, the API serves no files. |
| `APP_VERSION` | Build time only: `pnpm run gen` writes it into `apps/api/src/version.ts`. Default `dev`; the deploy workflow sets the first 7 characters of the commit. |

The three `WEG_*` variables are the identity of the WEG. A missing or invalid one stops the start; the error names the variable, never its value. Until the sign-in of stage 1b exists, `/api/identity` and the footer are public, so the Vercel production project gets the invented example values from `.env.example`, not the real ones. The real values go in together with the sign-in. Never commit real values: put them only in the Vercel project (once the sign-in exists) and in the environment of your own Docker container. Set the three variables in the Vercel app project before the first deploy: a missing or invalid one fails the app start (the Vercel function, the Docker container), not `db:migrate`, which needs only `DATABASE_URL`. The repository is public, and `.env.example` and `compose.yaml` hold invented examples only.

## Tests

All four test layers exist from the start. Which test a change needs:

- An API route gets a Vitest test in `apps/api/test/` that boots the app with the Nest testing module (`createTestApp` from `#test/test-app`) against PGlite, Postgres in process, so no database server is needed.
- Web logic gets an Angular unit test (`*.spec.ts` next to the code, `ng test` with Vitest and jsdom).
- A component gets a story (`*.stories.ts`) with a `play` function. `test:stories` runs every story in Chromium with its axe check, in light and in dark.
- A user flow gets a Playwright test in `e2e/tests/`, run against the Docker image with its own Postgres and checked by axe in light and dark. Tests tagged `@smoke` are read-only; the deploy workflow runs them against production.

The commands and pitfalls are in [docs/agents/testing.md](docs/agents/testing.md).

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

- `check`: `pnpm run gen`, `vp check --deny-warnings`, `pnpm check:catalog`, `pnpm check:vite-plus`, `pnpm cspell`, `pnpm lint:css`, the web `lint:templates`, `pnpm cve` (dependency advisories) and, on pull requests, Commitlint over all commits and over the pull request title (the squash commit on `main` takes the title).
- `test`: `vp test run --coverage` and the web unit tests with coverage (both write lcov), the component tests in Chromium, then the SonarQube Cloud scan with both coverage reports. The scan runs on `main` and on pull requests from this repository (not from forks, they get no secrets) and needs the repository secret `SONAR_TOKEN`.
- `build`: `pnpm run build` (shared, the web app and the API).
- `e2e`: builds shared, installs Chromium and runs `test:e2e`, which builds the Docker image and runs every Playwright test against it. On failure it uploads the Playwright report and the traces as the artifact `playwright-report`. The image is built and tested here, not published.

`pnpm run ci` runs the same commands locally, without `pnpm cve` and the pull-request-only steps. `scripts/workflows.test.ts` checks one direction: every command of the `ci` script is a `run:` step in `ci.yml`. A step added only to the workflow does not fail it. The `main` ruleset requires `check`. With the owner's OK, `test`, `build` and `e2e` become required status checks when the pull request that adds them is merged (plan 1a, Task 10 Step 10).

`voidzero-dev/setup-vp` sets up Vite+, Node (from `engines.node` in `package.json`) and pnpm (from `packageManager`), and installs the dependencies with `--frozen-lockfile`. A newer push cancels the running checks of the same pull request; on `main`, every commit keeps its run.

## Deployment

The app has two delivery paths with the same code: Vercel for production, and the Docker image, which keeps it ready to move to an EU host. Business logic uses no Vercel-specific API. Vercel specifics live only in the function's entry `apps/api/src/vercel.ts`, the build output script `apps/api/scripts/build-vercel-output.ts`, `apps/api/vercel.json` and the workflows.

### Vercel

- The Vercel project `wegweiser` has the Root Directory `apps/api`, the framework preset NestJS and its functions in `fra1`. It is not connected to the repository: only the deploy workflow deploys it.
- Vercel builds nothing, so its NestJS preset does not apply. After the workspace build, the api script `build:vercel` (`apps/api/scripts/build-vercel-output.ts`) writes our own [Build Output](https://vercel.com/docs/build-output-api/v3) to `.vercel/output/` (git-ignored), and `vercel deploy --prebuilt` uploads it as it is:
  - `static/`: the web build, which Vercel's CDN serves from the same origin.
  - `functions/api.func/`: the API as one Vercel Function in `fra1`, on the Node version of `engines.node`. It holds the production install of `@wegweiser/api` (`pnpm deploy --prod`, as in the Dockerfile). Its entry `dist/vercel.js` starts the Nest app on the first request and keeps it for the later ones; `main.ts`, which listens on a port, stays the entry of the Docker image.
  - `config.json`: the routes. Every response gets the headers of `SECURITY_HEADERS` (`apps/api/src/security-headers.ts`), which the app itself sets too, so both delivery paths send the same ones. Files and the function answer first. `/api` and every path below it go to the function with the path of the request. Every other path gets `index.html`, so a reload on a deep link shows the app while an unknown `/api` path keeps its JSON 404.
  - `apps/api/test/build-vercel-output.test.ts` checks the routes and the function's configuration.
- The workflows run the Vercel CLI from `deploy-tools/`, a pnpm project of its own outside the workspace, with its own lockfile and the trust-policy exceptions for the CLI (see [docs/agents/tooling.md](docs/agents/tooling.md#deploy-tools)).
- `apps/api/vercel.json` holds only what a prebuilt deploy still reads: `regions` (`fra1`), which the CLI sends with the deployment, and `git.deploymentEnabled: false`, which keeps Vercel from deploying on its own should the project ever be connected to the repository. `apps/api/test/vercel-config.test.ts` checks it.
- `.github/workflows/deploy.yml` runs after a green CI run of a push to `main`, one deploy at a time:
  1. It compares the tested commit with the tip of `main` and stops when `main` has moved on. CI runs can finish out of order; this keeps an older commit from replacing a newer one in production. The newer commit deploys once its own CI run is green.
  2. It builds the workspace (`pnpm run build`) with `APP_VERSION` set to the first 7 characters of the commit, then writes the build output (`pnpm --filter @wegweiser/api run build:vercel`). The workspace build also leaves `apps/api/dist`, which has the migration script.
  3. It runs the migrations with the direct connection string `DATABASE_URL_UNPOOLED`. A failing build stops the job before this step, so the database stays untouched.
  4. It runs `vercel deploy --prebuilt --prod`. `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` name the project, so the job neither pulls the project settings nor lets Vercel build.
  5. It runs the `@smoke` Playwright tests against `APP_URL`, which also check that `/api/health` reports the deployed version.
- Migrations run before the new version goes live, so each one keeps the running version working: add first, remove in a later release.
- When the smoke tests fail, the deploy is red. `vercel rollback` (or Instant Rollback in the Vercel dashboard) restores the previous production deployment.
- Setup by the owner (Settings, Secrets and variables, Actions): the secrets `VERCEL_TOKEN` and `DATABASE_URL_UNPOOLED` (the direct connection string from the Neon console), and the variables `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_STORYBOOK_PROJECT_ID`, `APP_URL` (the production URL of `wegweiser`) and `STORYBOOK_URL`. The Neon integration of the Vercel project sets `DATABASE_URL` for the function.

### Docker image

- `Dockerfile` builds one image with the API and the web build. The API serves the web app itself (`WEB_DIST_DIR=/app/web`), migrates the database at start and listens on port 8080.
- `docker compose up --build` runs the image against its own Postgres on <http://localhost:8080>. The image reads `DATABASE_URL` and the three `WEG_*` variables (all required), `PORT` (8080) and `WEB_DIST_DIR` (`/app/web`); the build argument `APP_VERSION` sets the version it reports.
- Run the image behind a reverse proxy that overwrites `X-Forwarded-For`, as Vercel does. The rate limits (from the sign-in on) key on the client address in that header; a directly exposed container would let a client choose its own address.
- CI's `e2e` job builds and tests the image. It is not published; that waits until the app moves to an EU host.

### Storybook

- The Storybook is its own Vercel project, `wegweiser-storybook` (preset Other, no build command, not connected to the repository). Vercel Authentication protects all of its deployments, production included, so only people with access to Alex's Vercel team can open it. Alex grants that access in the Vercel dashboard.
- `.github/workflows/storybook.yml` builds the Storybook and deploys `apps/web/storybook-static` after a green CI run of a push to `main`, with the same tip-of-`main` check. Before and after the deploy, `scripts/check-storybook-protection.ts` requests `STORYBOOK_URL` without signing in and expects `401` or a `302` whose redirect leads to `vercel.com` (the sign-in). Any other answer (a `302` elsewhere or without a location included, `200` above all) means the protection is off or the URL is wrong: the job fails, and before the deploy it fails without deploying. Never remove that check.

## Public repository

The code is public, the Storybook is not (Vercel Authentication). The app gets its sign-in with plan 1b; until then its production URL shows only the empty shell with the invented example identity, because the real `WEG_*` values arrive together with the sign-in.

- Secrets never enter the repository. Local values live in `.env` (git-ignored), and `.env.example` lists the names. Deploy credentials are GitHub secrets. `compose.yaml` holds only throwaway credentials for the local Postgres.
- Fixtures, stories and tests use invented example data only: no real names of owners, residents or property management staff, and no real amounts.
- Workflows declare minimal `permissions`, pin every action by commit SHA and never use `pull_request_target`. They deploy only after CI on `main`, and only in this repository (`github.repository_owner == 'mheob'`).

## Security scanning

Four services look at the code and the dependencies. None needs a secret except SonarQube Cloud.

- **cve-lite (`pnpm cve`):**
  - It checks `pnpm-lock.yaml` against OSV and the npm registry advisories and fails on `high` or `critical` (`cve-lite . --fail-on high --verbose`, cache in `.cache/cve-lite`).
  - It runs locally in the `pre-push` hook (skipped when `CI` is set) and in the CI `check` job.
  - It knows only OSV and npm advisories. Snyk uses its own database and can report more, so a clean `pnpm cve` does not mean a clean Snyk check.
  - Fix a finding by updating the dependency or, when the parent has no fix yet, with a scoped entry in `overrides` in `pnpm-workspace.yaml`.
- **SonarQube Cloud** analyzes in CI (job `test`), not through Automatic Analysis (that cannot import coverage).
  - `sonar-project.properties` holds the organization `mheob`, the project key `mheob_wegweiser`, the paths and the coverage reports. It scans `apps/api/src`, `apps/web/src`, `packages/shared/src`, `tools/src` and `scripts`; tests and stories count as test code, and the copied design system files (`tokens.css`, `bundle.css`) are left out.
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
