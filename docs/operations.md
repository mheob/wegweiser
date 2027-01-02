# Operations

The reference for running, checking, deploying and releasing WEGweiser. The [README](../README.md) has the quick start.

## Local development

- `pnpm install` also installs the Git hooks (`.vite-hooks/`) through `vp config`. The `pre-commit` hook runs `vp staged`, the `commit-msg` hook runs Commitlint, and the `pre-push` hook runs `pnpm exec changeset status --since=origin/main` and `pnpm cve`. The `pre-push` hook is skipped when `CI` is set: CI runs `pnpm cve` itself and has no changeset check.
- `pnpm run gen` writes the generated, git-ignored files: `apps/api/src/version.ts` (the version `/api/health` reports) and the app icons in `apps/web/public/app-icons/`. Type checks and tests need them, so run it once after a fresh checkout. The apps' `build` and `test` scripts, the API's `dev` and the web app's `start` run it themselves.
- `docker compose up -d db` starts only the local Postgres 18 on port 5432, in the background. Without `-d` it holds the terminal; `docker compose stop db` stops it again. `compose.yaml` holds throwaway credentials for it, no secrets. On its first start it creates the login of the role `wegweiser_app` (`docker/postgres-init/`). A database from before stage 1c lacks that login: run `docker compose down -v` once, which deletes the local data (or see [CONTRIBUTING.md](../.github/CONTRIBUTING.md#setup)).
- The API's `dev` and `start` run Node against `dist/` (`dev` rebuilds it), where `@wegweiser/shared` resolves to its `dist/` too. So build `@wegweiser/shared` once, and again after changing it.
- The API's `dev` loads `.env`, rebuilds on every change and listens on port 3000. Its `start` runs `node dist/main.js` without loading `.env`: set the variables in the shell first.
- `pnpm --filter @wegweiser/web start` serves the app on <http://localhost:4200> and forwards `/api` to the API (`apps/web/proxy.conf.json`).
- `node tools/src/sync-design.ts` copies the design system (tokens, components, fonts, logos, icons) from the git-ignored `design/` folder into `apps/web`. Run it only when the design system changes.
- Besides the workspace, TypeScript, Vite+ and editor files, the root holds only these tool configs: `commitlint.config.ts`, `sonar-project.properties`, `.cspell.json`, `.codebook.toml`. A tool config that can live in `.github/` or `.claude/` goes there (`renovate.json`, `SECURITY.md`, `CONTRIBUTING.md`, `CODEOWNERS`, the workflows). The toolchain rules are in [docs/agents/tooling.md](agents/tooling.md). Dependencies are declared as `catalog:`, and their versions live only in `pnpm-workspace.yaml`. The one exception is `deploy-tools/`, the Vercel CLI as a pnpm project of its own outside the workspace (see [Vercel](#vercel)).

### Sign-in in development

- Keep `APP_ORIGIN=http://localhost:4200` in `.env`: the browser talks to the dev server, which forwards `/api` to the API, and Better Auth and the passkeys compare `APP_ORIGIN` with the browser's origin.
- Passkeys work on `localhost`, because browsers treat it as a secure context. A passkey belongs to the host it was created on, so one made on `localhost` works nowhere else.
- Google and Microsoft stay off unless both variables of a provider are set.
- `db:migrate` also rewrites what SQL cannot, such as stored phone numbers into the E.123 notation (`apps/api/src/db/phone-format.ts`); a second run changes nothing.
- The migration and the first-admin script do not load `.env` themselves, so the README's commands start them with `node --env-file`. The first-admin command refuses a second first admin; `docker compose down -v` empties the local database.

## Commands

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
| `vite`, `vitest` and `@vitest/*` match Vite+, and every project gets one Vite+ copy | `pnpm check:vite-plus` |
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

`pnpm run ci` runs, in this order: `gen`, `vp check --deny-warnings`, `check:catalog`, `check:vite-plus`, `cspell`, `lint:css`, the web `lint:templates`, `vp test run`, the web `test`, `build`, the API `build:vercel` (the Vercel output and its check), the web `test:stories` and `test:e2e`. It needs Docker running, the ports 5432 and 8080 free and Playwright's Chromium (`pnpm --filter @wegweiser/web exec playwright install chromium`, once per Playwright version). Afterwards `docker compose down -v` removes the stopped test stack.

## Environment variables

`.env.example` lists them; copy it to `.env` (git-ignored) for local development. The running API reads them only through `readConfig` (`apps/api/src/config.ts`); `APP_VERSION` is an input of the build.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Postgres connection URL of the owner, for the migrations only. The running app never reads it (see [Database roles and connections](#database-roles-and-connections)). |
| `APP_DATABASE_URL` | Postgres connection URL of the role `wegweiser_app`, required by the running app and its commands. Locally `postgres://wegweiser_app:wegweiser_app@localhost:5432/wegweiser`; on Vercel the pooled Neon URL with this role. |
| `WEG_ADDRESS` | Street address of the WEG, required, not empty. The API serves it at `GET /api/identity`; the app shows it in the side navigation and the footer. |
| `WEG_CONTACT_EMAIL` | Contact e-mail address of the Verwaltungsbeirat, required, must be a valid address. Shown in the footer and in the help. The help also serves it without a session (`GET /api/contact`), so it is public and must stay a role address of the board, never a person's own address. |
| `APP_ORIGIN` | The origin the browser sees, required: `https://…` without a path or a trailing slash, or `http://localhost:<port>` locally. Better Auth, the passkeys and the invitation links use it. Locally `http://localhost:4200` (the dev server), `http://localhost:8080` in the Compose stack, `https://beirat.weg-ths.de` on Vercel. |
| `AUTH_SECRET` | Signs and encrypts the sign-in cookies and the stored provider tokens, required, at least 32 characters (`openssl rand -base64 32`). A value of its own for each environment, never reused. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The OAuth client for the sign-in with Google, optional: both or none. Its redirect URI is `<APP_ORIGIN>/api/auth/callback/google`. |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | The Microsoft Entra app for the sign-in with Microsoft, optional: both or none. It takes work and personal accounts (tenant `common`); its redirect URI is `<APP_ORIGIN>/api/auth/callback/microsoft`. |
| `MAIL_FROM`, `SCALEWAY_PROJECT_ID`, `SCALEWAY_SECRET_KEY` | The mail service, optional: all three or none. Without them no mail goes out (see [Mail](#mail)). |
| `CRON_SECRET` | What a caller of `GET /api/jobs/<name>` must send, optional, at least 32 characters (`openssl rand -hex 32`). Without it the job routes answer 404 (see [Scheduled jobs](#scheduled-jobs)). |
| `SCHEDULER` | `internal` runs the scheduled jobs inside the app, for a host without a scheduler of its own. Default `off`, as on Vercel. |
| `PORT` | Port the API listens on. Default 3000, 8080 in the Docker image. |
| `WEB_DIST_DIR` | Folder with the web build that the API serves itself, as in the Docker image (`/app/web`). Unset, the API serves no files. |
| `FILE_STORAGE_DIR` | Folder of the file storage on disk, `/app/files` in the Docker image. Leave it unset on Vercel, whose functions have no disk that lasts. |
| `BLOB_STORE_ID` | The id of the Vercel Blob store, for production on Vercel. The function signs in to it with a short-lived token that Vercel gives it (OIDC). Never set it locally: with `VERCEL_OIDC_TOKEN` or the Vercel CLI of a linked project, the app would sign in to the production store from there too. |
| `BLOB_READ_WRITE_TOKEN` | A secret token that names a Vercel Blob store and opens it, for a place without that sign-in: previews and local development. |
| `APP_VERSION` | Build time only: `pnpm run gen` writes it into `apps/api/src/version.ts`. Default `dev`; the deploy workflow sets the first 7 characters of the commit. |

For a database that is not local, the app and the migrations set `sslmode=verify-full` on both URLs, so its certificate must be valid for its host name; local are `localhost`, the loopback addresses, a Unix socket and the Compose service `db`.

Set only one of `FILE_STORAGE_DIR`, `BLOB_STORE_ID` and `BLOB_READ_WRITE_TOKEN`; two of them stop the start. Without any of them, attachments are switched off (see [File storage](#file-storage)).

A missing or invalid variable stops the start; the error names the variable, never its value. It fails the app start (the Vercel function, the Docker container), not `db:migrate`, which needs only `DATABASE_URL`.

### Database roles and connections

The app connects as `wegweiser_app`, a role that can add entries to the history but never change or delete them. Only the migrations connect as the owner of the tables. There is no fallback from one variable to the other, and the app refuses to start when its role could change the history, for example because `APP_DATABASE_URL` holds the owner's connection. When the database does not answer this check within 3 seconds, the app starts and logs a warning.

| Entry point | Variable | Role |
| --- | --- | --- |
| Vercel function | `APP_DATABASE_URL` (pooled) | `wegweiser_app` |
| `db:migrate` in `deploy.yml` | `DATABASE_URL`, from the GitHub secret `DATABASE_URL_UNPOOLED` | owner |
| Docker image, first the migration | `DATABASE_URL` | owner |
| Docker image, then the app | `APP_DATABASE_URL` | `wegweiser_app` |
| Local `dev` of the API | `APP_DATABASE_URL` from `.env` | `wegweiser_app` |
| Local `db:migrate` | `DATABASE_URL` from `.env` | owner `wegweiser` |
| `admin:invite-first` and `mail:test` | `APP_DATABASE_URL` | `wegweiser_app` |
| API tests (PGlite) | none: migrated as superuser, then `SET ROLE` | `wegweiser_app` |

The migration creates the role without a login. In production the owner gives it one, once, before the first deploy that needs it:

1. In the Neon SQL editor, as the owner: `CREATE ROLE wegweiser_app WITH LOGIN PASSWORD '<password>';` with a password from `openssl rand -base64 24`, kept in the password manager. Do not use Neon's Roles page: a role made there belongs to `neon_superuser` and could change the history. When the role exists already, use `ALTER ROLE` instead of `CREATE ROLE`.
2. Take the pooled connection string from the Neon console, replace user and password (percent-encode `+`, `/` and `=` in it), and set it as the sensitive variable `APP_DATABASE_URL` in the Vercel project.
3. Check it: `psql '<connection string>' -c 'select current_user'` prints `wegweiser_app`.

The two `WEG_*` variables are the identity of the WEG. `GET /api/identity` answers only a signed-in person whose setup is complete, and the app loads it only after the sign-in, so the real values belong in the Vercel project and in the environment of your own Docker container. Never commit real values or secrets: the repository is public, and `.env.example` and `compose.yaml` hold invented examples and throwaway values only.

## Spell check

Prose is checked in English and German, in CI and in the editor:

- **cspell** is the check. `pnpm cspell` runs in the CI `check` job and reads `.cspell.json`.
- **Codebook** is the editor integration. It reads `.codebook.toml`.
- Both files keep the same word list. When you add a word in either, run `pnpm cspell:sync` to merge the lists into both files. `pnpm cspell` fails when they differ. To remove a word, delete it from both files.

Fix a real typo instead of adding it to the list.

## CI

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`. A branch with a pull request is checked once, by the pull request run; a push run beside it would check the same commit twice. A branch without a pull request is not checked (the hooks are its check).

When only documentation changed (`*.md`, `docs/`, `LICENSE`), `test`, `build`, `e2e` and `screenshots` are skipped and `check` still runs. The job `changes` decides it: it compares a pull request as a whole with its base, and a push to `main` with the last green run on `main`, so a docs commit never turns `main` green over untested code. Such a merge still deploys. Keep the condition on the jobs: a `paths` filter on the workflow would leave the required checks pending, and nothing could merge.

- `check`: `pnpm run gen`, `vp check --deny-warnings`, `pnpm check:catalog`, `pnpm check:vite-plus`, `pnpm cspell`, `pnpm lint:css`, the web `lint:templates`, `pnpm cve` (dependency advisories) and, on pull requests, Commitlint over all commits and over the pull request title (the squash commit on `main` takes the title).
- `test`: `vp test run --coverage` and the web unit tests with coverage (both write lcov), the component tests in Chromium (with coverage, lcov too), then the SonarQube Cloud scan with the three coverage reports. The scan runs on `main` and on pull requests from this repository (not from forks, they get no secrets) and needs the repository secret `SONAR_TOKEN`.
- `build`: `pnpm run build` (shared, the web app and the API), then `pnpm --filter @wegweiser/api run build:vercel`, which writes the Vercel output and fails when the function holds a test or build tool or exceeds Vercel's limits.
- `e2e`: builds shared, installs Chromium and runs `test:e2e`, which builds the Docker image and runs every Playwright test against it. On failure it uploads the Playwright report and the traces as the artifact `playwright-report`. The image is built and tested here, not published.
- `screenshots`: after `e2e`; builds shared and runs `pnpm --filter @wegweiser/e2e run screenshots`, which compares the help screenshots with the app in the pinned Playwright container. On failure it uploads the differences as the artifact `screenshot-differences`. An out-of-date image is renewed by the workflow `renew-screenshots.yml` ("Renew screenshots", started by hand with the pull request's branch): it takes the images again without any token, then creates the token of the helper app, commits `chore(help): renew screenshots` to the branch and pushes it, which starts CI again. It refuses the default branch.

`pnpm run ci` runs the same commands locally, without `pnpm cve` and the pull-request-only steps. `scripts/workflows.test.ts` checks one direction: every command of the `ci` script is a `run:` step in `ci.yml`. A step added only to the workflow does not fail it. The `main` ruleset requires `check`, `test`, `build`, `e2e`, `screenshots` and the Snyk check.

`voidzero-dev/setup-vp` sets up Vite+, Node (from `engines.node` in `package.json`) and pnpm (from `packageManager`), and installs the dependencies with `--frozen-lockfile`. A newer push cancels the running checks of the same pull request; on `main`, every commit keeps its run.

## Deployment

The app has two delivery paths with the same code: Vercel for production, and the Docker image, which keeps it ready to move to an EU host. Business logic uses no Vercel-specific API. Vercel specifics live only in the function's entry `apps/api/src/vercel.ts`, the adapter of the file storage `apps/api/src/storage/blob-storage.ts`, the build output script `apps/api/scripts/build-vercel-output.ts`, `apps/api/vercel.json` and the workflows.

### Vercel

- The Vercel project `wegweiser` has the Root Directory `apps/api`, the framework preset NestJS and its functions in `fra1`. It is not connected to the repository: only the deploy workflow deploys it.
- Vercel builds nothing, so its NestJS preset does not apply. After the workspace build, the api script `build:vercel` (`apps/api/scripts/build-vercel-output.ts`) writes our own [Build Output](https://vercel.com/docs/build-output-api/v3) to `.vercel/output/` (git-ignored), and `vercel deploy --prebuilt` uploads it as it is:
  - `static/`: the web build, which Vercel's CDN serves from the same origin.
  - `functions/api.func/`: the API as one Vercel Function in `fra1`, on the Node version of `engines.node`. It holds the production install of `@wegweiser/api` (`pnpm deploy --prod`, as in the Dockerfile). Its entry `dist/vercel.js` starts the Nest app on the first request and keeps it for the later ones; `main.ts`, which listens on a port, stays the entry of the Docker image.
  - `config.json`: the routes and the cron jobs (see [Scheduled jobs](#scheduled-jobs)). Every response gets the headers of `SECURITY_HEADERS` (`apps/api/src/security-headers.ts`), which the app itself sets too, so both delivery paths send the same ones. Files and the function answer first. `/api` and every path below it go to the function with the path of the request. Every other path gets `index.html`, so a reload on a deep link shows the app while an unknown `/api` path keeps its JSON 404.
  - The script fails when the function holds a test or build tool, or the output exceeds what Vercel accepts: 15,000 files and symbolic links, 250 MB for the function (see [docs/agents/tooling.md](agents/tooling.md#production-install)).
  - `apps/api/test/build-vercel-output.test.ts` checks the routes, the function's configuration and these limits.
- The workflows run the Vercel CLI from `deploy-tools/`, a pnpm project of its own outside the workspace, with its own lockfile and the trust-policy exceptions for the CLI (see [docs/agents/tooling.md](agents/tooling.md#deploy-tools)).
- `apps/api/vercel.json` holds only what a prebuilt deploy still reads: `regions` (`fra1`), which the CLI sends with the deployment, and `git.deploymentEnabled: false`, which keeps Vercel from deploying on its own should the project ever be connected to the repository. `apps/api/test/vercel-config.test.ts` checks it.
- `.github/workflows/deploy.yml` runs after a green CI run of a push to `main`, one deploy at a time:
  1. It compares the tested commit with the tip of `main` and stops when `main` has moved on. CI runs can finish out of order; this keeps an older commit from replacing a newer one in production. The newer commit deploys once its own CI run is green.
  2. It builds the workspace (`pnpm run build`) with `APP_VERSION` set to the first 7 characters of the commit, then writes the build output (`pnpm --filter @wegweiser/api run build:vercel`). The workspace build also leaves `apps/api/dist`, which has the migration script.
  3. It runs the migrations with the direct connection string `DATABASE_URL_UNPOOLED`. A failing build stops the job before this step, so the database stays untouched.
  4. It runs `vercel deploy --prebuilt --prod`. `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` name the project, so the job neither pulls the project settings nor lets Vercel build.
  5. It runs the `@smoke` Playwright tests against `APP_URL`, which also check that `/api/health` reports the deployed version.
- Migrations run before the new version goes live, so each one keeps the running version working: add first, remove in a later release.
- When the smoke tests fail, the deploy is red. `vercel rollback` (or Instant Rollback in the Vercel dashboard) restores the previous production deployment.
- Once custom fields are in use, do not roll back past the release that brought them: fix forward. The older version cannot open a task whose history has a changed field, deletes amounts without an entry in the audit history, and answers 500 when someone deletes a company that a task names. The same answer comes from a version before the maintenance entries when someone deletes a company that one of them names.
- Once an execution of the maintenance has a file, do not roll back past the release that brought those files: fix forward. The nightly `retention` job of an older version does not know them and deletes them from the storage.
- Once any weekly entry exists, or a reminder of the maintenance waits to be sent, do not roll back past the release that brought the weekly checks and the reminders: fix forward. In the older version "End" leaves the period of the weeks open, so that a later "Resume" fails, and a waiting `maintenance.*` notification breaks the whole mail of that person. Once a week was confirmed or dropped, the older version also cannot open an entry whose history names weeks, knows neither the weeks nor their photos, and lets someone delete the entry with all of them.
- Setup by the owner (Settings, Secrets and variables, Actions): the secrets `VERCEL_TOKEN` and `DATABASE_URL_UNPOOLED` (the direct connection string from the Neon console), and the variables `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_STORYBOOK_PROJECT_ID`, `APP_URL` (the production URL of `wegweiser`) and `STORYBOOK_URL`. The Neon integration of the Vercel project also sets `DATABASE_URL`, which the app does not read.
- Variables of the app project `wegweiser` (Settings, Environment Variables), set by the owner (see [Environment variables](#environment-variables)):
  - Production: `APP_DATABASE_URL` (see [Database roles and connections](#database-roles-and-connections)), `BLOB_STORE_ID` (see [File storage](#file-storage)), a `CRON_SECRET` of its own, the three mail variables once the mail service is set up, `APP_ORIGIN=https://beirat.weg-ths.de`, an `AUTH_SECRET` of its own (`openssl rand -base64 32`, kept in the password manager), the two `WEG_*` variables with the real values, and the Google and Microsoft pairs. The Google OAuth client and the Microsoft Entra app list the redirect URIs `https://beirat.weg-ths.de/api/auth/callback/google` and `https://beirat.weg-ths.de/api/auth/callback/microsoft`.
  - Preview: `APP_DATABASE_URL`, `BLOB_READ_WRITE_TOKEN` of the development store, an `AUTH_SECRET` of its own, the same `APP_ORIGIN` and the two `WEG_*` variables.

### Preview deployments

The deploy workflow deploys production only. A preview is a deploy without `--prod`, made by hand, for example to check the headers before a merge.

- Nobody can sign in on a preview. `APP_ORIGIN` is the production origin, so Better Auth refuses requests from the preview's origin, and a passkey belongs to the production host. A preview shows the sign-in page, and `/api/me` answers 401.
- Vercel's preview toolbar loads a script from Vercel, which the Content Security Policy blocks (`script-src 'self'`). Switch the toolbar off for the project instead of loosening the policy.

### File storage

Attachments are stored behind one interface (`apps/api/src/storage/file-storage.ts`) in a folder on disk or in a private [Vercel Blob](https://vercel.com/docs/vercel-blob) store.

| Where the app runs | Variable | Storage |
| --- | --- | --- |
| Vercel, Production | `BLOB_STORE_ID` | the production store |
| Vercel, Preview and Development | `BLOB_READ_WRITE_TOKEN` | the development store |
| Local `dev` of the API | `FILE_STORAGE_DIR`, or the token of the development store | a folder, or the development store |
| Docker image | `FILE_STORAGE_DIR` (`/app/files`) | the volume mounted there |

- There are two stores, both private and in Frankfurt (`fra1`). Region and access are chosen when a store is created and cannot be changed later: a wrong one needs a new store. Connect the production store only to Production and the development store only to Preview and Development, so that each environment has exactly one of the two variables.
- **Upload:** the browser sends a file straight to `https://vercel.com/api/blob/`, with an address that the API signs for one hour, one key, one type and one largest size. The bytes pass through that address of Vercel and are stored in Frankfurt. It is the only foreign address in the Content Security Policy.
- **Download:** only through the API, after the rights check. The function streams the file (`supportsResponseStreaming` in the build output), for at most five minutes (`maxDuration`). The address of a file in the store answers 403 without the credentials.
- **Never point another database at the production store**, or the production database at another store. The daily job removes files that no row of the database points to (see [Retention](#retention)). Its safety stop helps only in part: once one of the tables with files has a row, it stops only when more than 20 files, and more than half of all, have none; it counts `task_attachments` and `maintenance_files` together, so it does not stop at once when only one of them is lost or restored alone. So a wrong database can cost up to 20 files that are older than a day, and an older copy of the right one even more.

### The first admin

Once per production database, after the first deploy on `beirat.weg-ths.de`, the owner invites the first admin, who then invites everyone else. Run the command locally, never in a GitHub workflow: it prints a link that signs in as an admin, and the logs of a public repository are public.

```sh
pnpm --filter @wegweiser/shared build
pnpm --filter @wegweiser/api build
APP_DATABASE_URL='<direct URL of wegweiser_app>' APP_ORIGIN=https://beirat.weg-ths.de AUTH_SECRET="$(openssl rand -base64 32)" WEG_ADDRESS='Musterstraße 1, 12345 Musterstadt' WEG_CONTACT_EMAIL=beirat@example.org pnpm --filter @wegweiser/api run admin:invite-first -- --name '<name>' --email '<address>'
```

- Build shared first: the command runs from `apps/api/dist/`, where `@wegweiser/shared` resolves to its own `dist/`.
- `APP_DATABASE_URL` is the direct connection string from the Neon console with the role `wegweiser_app` and its password. `APP_ORIGIN` is the production origin, because the link is built from it.
- `readConfig` also requires `AUTH_SECRET` and the two `WEG_*` variables, but the invitation uses none of them. Throwaway values are enough, so the production secret and the real identity stay out of the shell history.
- The command prints the link and the date it expires (7 days), and refuses when an admin exists already. The person opens the link, sets up a passkey and then a second way to sign in. The people page then shows them as `Aktiv` with the roles Admin and Beirat.

### Mail

The app sends mail through [Scaleway Transactional Email](https://www.scaleway.com/en/transactional-email-tem/) (region Paris), once `MAIL_FROM`, `SCALEWAY_PROJECT_ID` and `SCALEWAY_SECRET_KEY` are set. Until then no mail goes out, and the settings page says so.

- After an invitation, a reset or a reactivation, the people page always shows the link, the date it expires and a button to copy it. It also says whether the link went out by mail; when it did not, the admin forwards it by hand. The link is valid for 7 days and works once; a reset voids the person's older links.
- Notifications go out at once, in the daily summary at 7 a.m. (Europe/Berlin) or not at all, as each person chooses. A mail that fails stays pending: the job `notifications-retry` tries an immediate one again, the job `notifications-digest` a summary. After 5 failed attempts the app gives a notification up.
- Notifications that wait while mail is off are marked as skipped by the next job. They are not sent later, when mail is switched on. The reminders of the maintenance are the exception: while mail is off none is created, and the first morning with mail sends those that are due then.
- Test the setup from your own machine, never in a GitHub workflow. Build shared and the API first, as for [the first admin](#the-first-admin):

  ```sh
  APP_DATABASE_URL='<direct URL of wegweiser_app>' APP_ORIGIN=https://beirat.weg-ths.de AUTH_SECRET="$(openssl rand -base64 32)" WEG_ADDRESS='Musterstraße 1, 12345 Musterstadt' WEG_CONTACT_EMAIL=beirat@example.org MAIL_FROM='<sender>' SCALEWAY_PROJECT_ID='<id>' SCALEWAY_SECRET_KEY='<key>' pnpm --filter @wegweiser/api run mail:test -- --to '<your address>'
  ```

  It prints `Sent.`, or why it failed. The headers of the mail should show SPF, DKIM and DMARC as `pass`.

### Scheduled jobs

`apps/api/src/jobs/job-registry.ts` lists every job. The times are UTC:

| Job | Schedule | What it does |
| --- | --- | --- |
| `notifications-retry` | every 2 hours | Sends the mails again that failed or were too slow. |
| `notifications-digest` | 05:00 and 06:00 | Reminds of the tasks that are due today and of what the maintenance needs, then sends the daily summary. When one kind of reminder fails, the rest still goes out and the run counts as failed. It does all of it from 7 a.m. in Berlin on, in summer and in winter. |
| `retention` | 02:00 | Deletes what has passed its period (see [Retention](#retention)). |

- **Vercel** calls `GET /api/jobs/<name>` with `Authorization: Bearer <CRON_SECRET>`; it sends the variable `CRON_SECRET` of the project by itself. The build output registers the jobs. After a deploy they are listed under Settings, Cron Jobs, where "Run" starts one by hand.
- **Docker** has no scheduler of its own: `SCHEDULER=internal` makes the app run the same jobs itself. Run only one such container.
- **By hand**, against the Compose stack with the `CRON_SECRET` of `compose.yaml`:

  ```sh
  curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:8080/api/jobs/retention
  ```

- Every run is recorded in the table `job_runs`. A job that is running already is not started twice, and a failed one answers 500 and is logged without details.

### Retention

The job `retention` applies the rules in `apps/api/src/retention/retention-rules.ts`:

| Data | Kept for |
| --- | --- |
| Notifications and the record of sent summaries | 90 days |
| Invitations | 30 days |
| Expired sessions and other expired sign-in data | 1 day |
| Job runs | 90 days |
| Personal data of deactivated people | 3 years after the deactivation, then anonymized (to be confirmed, [issue 50](https://github.com/mheob/wegweiser/issues/50)) |
| Contacts, phone, e-mail, address and note of archived service providers | 3 years after the archive; company and trades stay. Bringing a provider back stops the period, and archiving it again starts a new one |
| Files of tasks and sub-tasks | 10 years after the completion of the task; a sub-task counts from its own completion, else, if it was never ticked off, from its parent's (one reopened after the parent's completion keeps its files). A task that is not completed, or reopened, keeps its files |
| Files of executions in the maintenance | 10 years after the day the execution was done |
| Photos and other files of confirmed weeks in the maintenance | 10 years after the Sunday of the latest week they belong to; weeks, results and notes stay |
| Names of those who took part in an execution of the maintenance | 10 years after the day it was done; day, result and note stay |
| Uploads that were announced and never confirmed | 1 day |
| Files in the storage that no row of `task_attachments` or `maintenance_files` points to | 1 day; at most 100 per run |
| History of rights and of changed amounts | never deleted, a changed amount not even when its task or field is gone; it names an anonymized person no more |

Without a file storage the four rules of files do nothing. A rule that fails does not stop the others; the job then answers 500, its run is `failed` in `job_runs`, and the log names the rule. A file that could not be removed has no row any more, so a later run removes it, unless the safety stop below applies.

The cleanup of files without a row has a safety stop: it removes nothing and fails the job (`OrphanSafetyStopError` in the log) while such files exist and the tables `task_attachments` and `maintenance_files` are both empty, or while more than 20 and more than half of the stored files have no row. That is what a restored, emptied or wrong database looks like. Check that the database and the storage belong together. Only when the files are really not needed any more, delete them by hand; the next run succeeds again.

An admin can delete the personal data of a deactivated person earlier on the people page.

### Docker image

- `Dockerfile` builds one image with the API and the web build. The API serves the web app itself (`WEB_DIST_DIR=/app/web`), migrates the database at start and listens on port 8080.
- `docker compose up --build` runs the image against its own Postgres on <http://localhost:8080>. The image reads `DATABASE_URL` (the migration), `APP_DATABASE_URL`, `APP_ORIGIN`, `AUTH_SECRET` and the two `WEG_*` variables (all required), the optional Google and Microsoft pairs, the three mail variables, `CRON_SECRET`, `SCHEDULER`, `PORT` (8080), `WEB_DIST_DIR` (`/app/web`) and `FILE_STORAGE_DIR` (`/app/files`, where uploaded files go: mount a volume there, as `compose.yaml` does, and back it up; a new named volume is ready, a bind mount or an existing volume owned by root must be made writable for the user `node`, uid 1000); the build argument `APP_VERSION` sets the version it reports. `compose.yaml` sets `APP_ORIGIN=http://localhost:8080` and a throwaway `AUTH_SECRET` for this local stack only.
- Run the image behind a reverse proxy that sets `X-Forwarded-For` to the single client address (overwrite, never append), as Vercel does. The rate limits key on that address, and Better Auth trusts only a header with one value: without it, or with a chain of addresses, all clients share one limit. A directly exposed container would let a client choose its own address.
- CI's `e2e` job builds and tests the image. It is not published; that waits until the app moves to an EU host.

### Storybook

- The Storybook is its own Vercel project, `wegweiser-storybook` (preset Other, no build command, not connected to the repository). Vercel Authentication protects all of its deployments, production included, so only people with access to Alex's Vercel team can open it. Alex grants that access in the Vercel dashboard.
- `.github/workflows/storybook.yml` builds the Storybook and deploys `apps/web/storybook-static` after a green CI run of a push to `main`, with the same tip-of-`main` check. Before and after the deploy, `scripts/check-storybook-protection.ts` requests `STORYBOOK_URL` without signing in and expects `401` or a `302` whose redirect leads to `vercel.com` (the sign-in). Any other answer (a `302` elsewhere or without a location included, `200` above all) means the protection is off or the URL is wrong: the job fails, and before the deploy it fails without deploying. Never remove that check.

## Public repository

The code is public, the Storybook is not (Vercel Authentication), and the app is not: only people an admin invited can sign in, and everything after the sign-in page, the identity of the WEG included, needs a signed-in person.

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
  - `sonar-project.properties` holds the organization `mheob`, the project key `mheob_wegweiser`, the paths and the coverage reports. It scans `apps/api/src`, `apps/web/src`, `packages/shared/src`, `tools/src` and `scripts`; tests, stories and the web test doubles (`testing/` folders) count as test code, and the copied design system files (`tokens.css`, `bundle.css`) are left out.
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
  - The owner's own pull requests bypass the review (see [Repository settings](#repository-settings)). That is why the release pull request must never be opened with the owner's token.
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
- `vite-plus`, its core (`@voidzero-dev/vite-plus-core`), `vitest`, `@vitest/coverage-v8` and `@vitest/browser-playwright` come together in one pull request, because the overrides in `pnpm-workspace.yaml` tie them to the versions that Vite+ bundles.
- `better-auth` and every `@better-auth/*` package come together in one pull request (group `better-auth`): the catalog pins them to one exact version (see [docs/agents/tooling.md](agents/tooling.md#better-auth)).
- `oxlint` and `oxfmt` get no updates of their own: they follow Vite+.

## Repository settings

- **Kodiak:**
  - [Kodiak](https://kodiakhq.com) merges a pull request as soon as all checks are green, without needing a label.
  - Its configuration is shared by all repositories and lives in `mheob/.github` (`.github/.kodiak.toml`); this repository has none of its own.
  - It squash-merges: the pull request's title and description become the commit message, then the branch is deleted.
  - So the title follows Conventional Commits, and closing keywords such as `Closes #123` belong in the pull request's description, not only in individual commits.
- **Issues first:** every pull request needs an issue, written in English, that exists before the pull request and that its description closes (see [CONTRIBUTING.md](../.github/CONTRIBUTING.md#pull-requests)).
- **Private vulnerability reporting** must be switched on in the repository settings. Without it the Security tab offers no "Report a vulnerability" button, and `SECURITY.md` points nowhere.
- **Major updates:** Renovate labels them `major ⚠️`. Kodiak does not merge them; they are reviewed and merged by hand.
- **Code-owner review:**
  - Pull requests need the approval of a code owner (`.github/CODEOWNERS`), which matters above all for Renovate's.
  - This is a repository setting, not a file: a branch ruleset for `main` with "Require a pull request before merging", "Require review from Code Owners" and the CI jobs as "Required status checks".
  - GitHub does not let authors approve their own pull requests. The ruleset therefore lists the owner (the repository admin role) in its bypass list, so the owner can merge their own pull requests.
