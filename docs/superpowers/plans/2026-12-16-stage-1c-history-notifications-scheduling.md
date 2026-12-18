# Stage 1c: History, Notifications and Scheduling – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every change to people and their roles leaves an entry in an audit history that nobody can change. People choose how they hear about changes by e-mail: immediately, once a day at 7:00 or not at all. Mails go out through Scaleway in the EU. Scheduled jobs send retries and digests and apply retention periods, the same way on Vercel and in the Docker image. Deactivated people are anonymized after three years or at once on request.

**Architecture:**
- **Audit history.** It is one table, `audit_entries`. Postgres enforces it in three ways:
  - A trigger rejects `UPDATE`, `DELETE` and `TRUNCATE`.
  - The running app connects as its own role, `wegweiser_app`, which has only `SELECT` and `INSERT` on append-only tables.
  - Migrations keep running as the owner.
- **Writing entries and notifications.** Every change writes its audit entry and its notifications in its own transaction. Notifications are rows in an outbox, with one delivery per channel. After the commit, the same request sends the immediate mails, so the database is woken only by real use.
- **Jobs.** A small job registry drives three jobs: retries, the daily digest and retention. Vercel Cron calls them over HTTP with a secret. In the Docker image, an in-process scheduler calls the same handlers. A lease in the database keeps runs from overlapping.
- **Building on 1b.** All of this plugs into plan 1b's `UsersService`, its mail port and its people administration.

**Tech Stack:**
- Everything from plans 1a and 1b.
- New in this plan:
  - `croner` 11.1.0 (no dependencies, checked on 2026-12-12) for the in-process scheduler in the Docker image.
  - No Scaleway SDK: the mail client is about 40 lines of code on `fetch`.
- The Scaleway API facts were checked on 2026-12-16 against Scaleway's JavaScript and Go SDKs and its documentation page "Sending an email using the Transactional Email API":
  - Endpoint: `POST https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails`.
  - Authentication: the header `X-Auth-Token` carries the secret key.
  - Body fields: `from: { email, name }`, `to: [{ email, name? }]`, `subject`, `text`, `html`, `project_id`.
  - `html` is not optional in either SDK, so it is always sent.
  - Subjects need at least 10 characters.
  - The answer is `{ emails: [...] }`.
- Neon budget (neon.com/pricing, checked on 2026-12-16):
  - The Free plan includes 100 CU-hours per project and month.
  - A database is suspended after 5 minutes without queries.
  - Each job run therefore costs about 5 minutes of compute. The registry caps the wake-ups per day (Task 8).

**Spec:**
- The main design, `docs/superpowers/specs/2026-12-01-wegweiser-design.md`.
- The stage 1c design, `docs/superpowers/specs/2026-12-16-stage-1c-history-notifications-scheduling-design.md`, approved by Alex on 2026-12-16. Read it first: it holds Alex's decisions, the approaches and the reasons.
- The decisions on #48 (mail provider) and #50 (retention model).

**Depends on:**
- Plan 1b (`2026-12-16-stage-1b-sign-in-and-roles.md`) is merged first. This plan builds on its section "User, role and rights model", the mail port (1b Task 4), the people administration (1b Task 6) and its web pages (1b Tasks 7, 9 and 10).
- The multilingual ground (`2026-12-17-multilingual-ground.md`, design `2026-12-17-multilingual-design.md`) is merged first. It adds `users.locale`, the message catalog in `packages/shared/src/i18n/`, the `t` pipe and `I18n` in the web app, the story helper `t`, and a guard that forbids German text in code and templates outside the catalog. This plan was written before it; where a text below is given in German, it is the German value of a message key, and the English value comes from the same catalog (Global Constraints, "Texts").
- Where the merged code of 1a or 1b differs from the names in this plan, follow the merged code, adapt this plan's paths and say so in the pull request.
- This plan changes these files from earlier plans:
  - `apps/api/src/config.ts` and `apps/api/src/db/migrate.ts`: the connection-string split.
  - `apps/api/test/support/test-app.ts`: tests run as the app role.
  - `apps/api/src/users/*` and `apps/api/src/db/users-repository.ts`: audit entries, notifications and anonymization.
  - `apps/api/src/mail/*`: new mail kinds and Scaleway.
  - `apps/api/vercel.json`: crons.
  - `compose.yaml` and `.env.example`.
  - `apps/web/src/app/settings/settings-page.*`, `apps/web/src/app/people/*` and `apps/web/src/app/app.routes.ts`.
- Read `docs/agents/security.md`, `docs/agents/testing.md`, `docs/agents/tooling.md` and `docs/agents/ui.md` before the tasks that touch their areas.

**Place in stage 1:**
- **1a:** skeleton, design system and tests.
- **1b:** sign-in, invitation, roles, CSP and the custom domain.
- **1c (this plan):** history, notifications, scheduling and the EU mail provider. Later stages only add their audit actions, notification kinds, jobs and retention rules.

## Prerequisites (Alex)

Tasks 1–11 run locally. These owner steps are sub-issues of the stage 1c epic (#11):

1. **Restricted database role (#81), before the merge.** From this plan on, the app connects only through `APP_DATABASE_URL`, and it does not start without it.
   - Order: Alex first creates `wegweiser_app` with login and a password in the Neon SQL editor, then sets the pooled connection string as `APP_DATABASE_URL` in Vercel (Production and Preview).
   - Only after that does the 1c deploy run. `deploy.yml` migrates and deploys back to back, so there is no gap after the migration in which to add the login. The migration then only adds the grants.
2. **Cron secret (#82), before the merge.** `CRON_SECRET` is set in Vercel for Production.
3. **Mail provider (#48), any time.**
   - The steps: a Scaleway account in `fr-par`, the domain `mail.weg-ths.de` with SPF, DKIM, DMARC and MX at INWX, an API key limited to Transactional Email, and these variables in Vercel Production:
     - `SCALEWAY_SECRET_KEY`
     - `SCALEWAY_PROJECT_ID`
     - `MAIL_FROM=noreply@mail.weg-ths.de`
   - Until then, production sends no mail: deliveries are marked skipped, and invitation links are passed on by hand as in 1b.
   - Once the keys are set, Alex checks the domain with `mail:test` (Task 12 Step 5).
4. **Retention values (#50), before production use.** 1c uses one value proposed there: deactivated people are anonymized after 3 years. #50 stays under stage 2 (#12), where the documents with their retention classes arrive; Alex confirms the values there.

## Global Constraints

- All Global Constraints of plans 1a and 1b apply.
- **Append-only:**
  - `audit_entries` is written only through `appendAudit` (Task 3).
  - No code under `apps/api/src` updates or deletes it, and a test enforces this.
  - A correction is a new entry with `corrects_id` and a reason.
  - Every later ledger table (costs, resolutions, approvals, reserve) becomes append-only in its migration with `select wegweiser_make_append_only('<table>');` (Task 2).
- **Database roles:**
  - The app connects only as `wegweiser_app` through `APP_DATABASE_URL`. There is no fallback to `DATABASE_URL`.
  - Migrations connect as the owner through `DATABASE_URL`.
  - At start, the app refuses to run when its role can change an append-only table (Task 2).
  - Production code never runs `SET`, `SET ROLE`, `RESET` or session advisory locks, because Neon's pooler does not support them. Only `apps/api/test/support/` uses `SET ROLE`.
- **One transaction per change:** a change, its audit entry and its notifications commit together or not at all.
- **Immediate mails:**
  - They are sent after the commit, inside the request, and awaited before the response.
  - All recipients of one request share one time limit of 4 seconds (`AbortSignal.timeout`, the token `MAIL_SEND_BUDGET_MS`).
  - 1b's access mails (invitation, reset, reactivation) follow the same rule: sent after the commit, under the same limit, and a failure only gives `mailSent: false`.
  - No fire-and-forget promise and no `waitUntil`: Vercel freezes the function after the response, and `@vercel/*` is banned in `src/`.
  - A failed or late mail stays pending for the retry job and never undoes the change.
- **Mail content:**
  - Mails are plain text. Scaleway also gets an escaped HTML twin of the same text.
  - Mails carry no tracking and no images.
  - Every subject has at least 10 characters (Scaleway's minimum).
  - Logs and error messages never contain addresses, subjects or mail content, only the HTTP status.
- **Address:** a mail uses `formOfAddress` of the recipient's roles at sending time.
- **Language:** a mail uses `users.locale` of the recipient at sending time, like the address.
- **Texts:**
  - Every text of this plan that is written in German (mails, settings, history page, dialogs) is the German value of a message key in `packages/shared/src/i18n/messages/de/` (namespaces `notification`, `audit`, `settings` and `people`), and each key has an English value. Code and templates use the key; the German text of a table or a test below stays the expected German output.
  - A message that depends on the address is one key with `{form, select, du {…} Sie {…} other {…}}`; counts use ICU `plural`.
  - Web stories and specs query by `t(key)` from `#storybook/translate`, never by a German literal, so they run in the English project too.
  - The history stores codes and values, never translated text (`reason` as the admin typed it is written content and stays as typed). Where this plan names a German text stored in the database (the anonymized name, the automatic reason), Tasks 7 and 10 replace it by a code, below.
- **Time:**
  - Times are stored in UTC.
  - The digest goes out at 07:00 Europe/Berlin.
  - Dates are shown through `formatBerlinDate(date, locale)` of `@wegweiser/shared` (`08.01.2027` in German, `8 January 2027` in English), and times as that date, a comma and `HH:mm`, both in Berlin time.
  - Code that decides by time (digest hour, retention periods, leases) reads the time from the `CLOCK` token (Task 2), never from `new Date()`.
- **Jobs:**
  - Every job is idempotent: it works from the state in the database, so a doubled run does nothing and a missed run is caught up by the next one.
  - Every job works in bounded batches.
  - Each job runs at most once an hour, and all jobs together wake the database at most 16 times a day (Task 8).
  - `/api/jobs/*` answers only with `CRON_SECRET`.
- **Amounts:**
  - History entries drop the amount fields declared per action unless the reader has `amounts.read` (Task 3).
  - A notification kind with amounts (stage 4 on) checks `amounts.read` per recipient when it renders.
- **Example data:**
  - Tests, stories and fixtures use the invented people Erika Beispiel, Max Muster and Paula Probe, with `@example.org` addresses.
  - Example reasons are like `Löschantrag vom 03.02.2027`.
- **Branch:** Everything is implemented on `feat/11-stage-1c-history-notifications` and merged with one pull request, or several split along task boundaries.

## Database roles and connections

| Entry point | Variable | Role |
|---|---|---|
| Vercel function (`main.ts`) | `APP_DATABASE_URL` (pooled) | `wegweiser_app` |
| `db:migrate` in `deploy.yml` | `DATABASE_URL` from the GitHub secret `DATABASE_URL_UNPOOLED` | owner |
| Docker `CMD`, first `node dist/db/migrate.js` | `DATABASE_URL` | owner |
| Docker `CMD`, then `node dist/main.js` | `APP_DATABASE_URL` | `wegweiser_app` |
| Local `pnpm --filter @wegweiser/api dev` | `APP_DATABASE_URL` from `.env` | `wegweiser_app` (compose password `wegweiser_app`) |
| Local `pnpm --filter @wegweiser/api run db:migrate` | `DATABASE_URL` from `.env` | owner `wegweiser` |
| API tests (PGlite) | none: migrated as superuser, then `SET ROLE wegweiser_app` | `wegweiser_app` |
| `admin:invite-first` and `mail:test` | `APP_DATABASE_URL` | `wegweiser_app` |

The Neon integration keeps setting `DATABASE_URL` in Vercel; the app no longer reads it.

## Review Focus

1. **The app runs as the owner by mistake.** Someone sets `APP_DATABASE_URL` to the owner's connection string. The trigger still protects the table, but the second layer would vanish without a trace. Expected: the app refuses to start, and the deploy's smoke tests fail. Test: Task 2.
2. **The mail service hangs or fails while someone saves.** An admin invites a person or changes a role while Scaleway does not answer or returns errors. Expected:
   - The answer comes within about 4 seconds.
   - The invitation or the role change is saved.
   - A notification stays pending for the retry job.
   - An invitation answers `mailSent: false`, and the admin page shows the link to pass on by hand.

   Test: Task 6.
3. **Vercel delivers a run twice, misses one or runs two at once.** Expected:
   - A doubled digest run sends one digest.
   - A missed run is caught up by the next one.
   - A second run while the first holds the lease is skipped.

   Tests: Tasks 6 and 8.
4. **The days the clocks change.** The digest still goes out at 07:00 Berlin time on 28 March 2027 and 31 October 2027, and not at 06:00. Test: Task 6.
5. **A person is deactivated or anonymized after a notification was created.** Expected: the waiting mail is skipped, never sent. Tests: Tasks 6 and 7.

---

### Task 1: Audit, notification and anonymization schemas in the shared package

**Files:**
- Create: `packages/shared/src/audit.ts`, `packages/shared/src/notifications.ts`
- Modify: `packages/shared/src/api.ts`, `packages/shared/src/auth-api.ts`, `packages/shared/src/index.ts`
- Test: `packages/shared/test/audit.test.ts`, `packages/shared/test/notifications.test.ts`, `packages/shared/test/auth-api.test.ts` (extended)

**Interfaces:**
- Consumes: `roleSchema`, `Role` (1b Task 1).
- Produces, all exported from `@wegweiser/shared`:
  - `AUDIT_ACTIONS = ['user.invited', 'user.roles_changed', 'user.access_reset', 'user.deactivated', 'user.reactivated', 'user.anonymized'] as const`, `type AuditAction`.
  - `AUDIT_DATA_SCHEMAS: { [A in AuditAction]: z.ZodType }`, each a strict object:
    - `user.invited`: `{ roles: Role[] }`
    - `user.roles_changed`: `{ before: Role[]; after: Role[] }`
    - all other actions: `{}`
  - `type AuditData<A extends AuditAction>`.
  - `auditEntrySchema`, a discriminated union on `action`, with these fields:
    - `id`: a string of digits
    - `occurredAt`: ISO
    - `actor`: `{ id: uuid; name: string | null } | null` (`name` is null for an anonymized person, Task 7)
    - `action`
    - `subject`: `{ type: string; id: string; name: string | null }`
    - `data`: the action's schema
    - `reason`: `string | null`
    - `correctsId`: `string | null`
  - `type AuditEntry`.
  - `auditListResponseSchema = { entries: AuditEntry[]; nextBefore: string | null }`, `auditListQuerySchema = { before?: string of digits }`, `AUDIT_PAGE_SIZE = 50`.
  - `NOTIFICATION_MODES = ['immediate', 'daily', 'off'] as const`, `type NotificationMode`, `DEFAULT_NOTIFICATION_MODE: NotificationMode = 'daily'`.
  - `notificationSettingsResponseSchema = { email: NotificationMode; mailEnabled: boolean }`, `notificationSettingsRequestSchema = { email: NotificationMode }`.
  - `anonymizeRequestSchema = { reason: string }` (trimmed, 3–200 characters) in `auth-api.ts`, next to 1b's people schemas.
  - `API_PATHS` gains:
    - `notificationSettings: '/api/me/notification-settings'`
    - `auditPeople: '/api/audit/people'`
    - `jobs: '/api/jobs'`
  - `API_ERROR_CODES` gains `not_deactivated`.

- [ ] **Step 1: Write the failing tests.**
  - `audit.test.ts`:
    - "accepts a role change entry": an entry with `action: 'user.roles_changed'`, `data: { before: ['property_management'], after: ['board'] }` and `actor: null` parses unchanged.
    - "rejects data that does not match the action": `user.roles_changed` with `data: { roles: ['board'] }` throws.
    - "rejects an unknown role": `user.invited` with `data: { roles: ['mayor'] }` throws.
    - "rejects extra data": `user.deactivated` with `data: { note: 'x' }` throws.
  - `notifications.test.ts`:
    - "the default mode is daily": `DEFAULT_NOTIFICATION_MODE` is `'daily'`.
    - "rejects an unknown mode": `notificationSettingsRequestSchema.parse({ email: 'weekly' })` throws.
  - `auth-api.test.ts`:
    - "trims the reason": `'  Löschantrag vom 03.02.2027 '` parses to `'Löschantrag vom 03.02.2027'`.
    - "rejects a reason shorter than 3 characters": `'ab'` and `'   '` throw.
- [ ] **Step 2: Run the tests.** `pnpm --filter @wegweiser/shared test`. Expected: FAIL.
- [ ] **Step 3: Implement** the two modules and the additions.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/shared test && vp check --deny-warnings && pnpm cspell`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(shared): add audit and notification schemas`

### Task 2: Runtime role, append-only guard, configuration and clock

**Files:**
- Create:
  - the custom migration `apps/api/drizzle/<n>_runtime_role.sql` (`pnpm --filter @wegweiser/api exec drizzle-kit generate --custom --name=runtime_role`)
  - `apps/api/src/db/runtime-role.ts`, `apps/api/src/common/clock.ts`
  - `apps/api/test/support/db-roles.ts`
  - `docker/postgres-init/01-app-role.sql`
- Modify: `apps/api/src/config.ts`, `apps/api/src/db/migrate.ts`, `apps/api/src/db/db.module.ts`, `apps/api/src/app.module.ts`, `apps/api/test/support/test-app.ts`, `compose.yaml`, `.env.example`
- Test: `apps/api/test/runtime-role.test.ts`, `apps/api/test/config.test.ts` (changed)

**Interfaces:**
- Consumes: `readConfig`, `AppConfig`, `MIGRATIONS_FOLDER`, `createTestApp` (1a); the 1b tables.
- Produces:
  - Configuration:
    - `AppConfig.databaseUrl` now comes from `APP_DATABASE_URL` (required, a `postgres://` or `postgresql://` URL). `readConfig` no longer reads `DATABASE_URL`, so a missing `APP_DATABASE_URL` is an error and never falls back.
    - `readMigrationConfig(env): { databaseUrl: string }` in `config.ts` reads only `DATABASE_URL`, with the same validation and the error `Invalid configuration: DATABASE_URL`.
    - `migrate.ts`, run directly, uses `readMigrationConfig`, so the migrations need neither the auth secret nor the app's connection string.
  - The migration `runtime_role`, in this order:
    1. It creates the role `wegweiser_app` with `NOLOGIN` only when it is missing (a `DO` block on `pg_roles`). The login and password come from the owner step (#81) or, locally, from the compose init script.
    2. `GRANT USAGE ON SCHEMA public`; `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public`; `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public`. This covers the 1b tables, which already exist.
    3. `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES` and `… GRANT USAGE, SELECT ON SEQUENCES` to `wegweiser_app`, for the tables later migrations create. No `TRUNCATE`.
    4. The trigger function `wegweiser_reject_change()`, which raises an exception with the message `<table> is append-only`.
    5. The function `wegweiser_make_append_only(target regclass)`. It creates the triggers `append_only_row` (`BEFORE UPDATE OR DELETE … FOR EACH ROW`) and `append_only_truncate` (`BEFORE TRUNCATE … FOR EACH STATEMENT`) on `target`, both calling `wegweiser_reject_change()`. Then it runs `REVOKE UPDATE, DELETE, TRUNCATE ON target FROM wegweiser_app`. It runs after the default grants, so the revoke wins.
  - `APP_DB_ROLE = 'wegweiser_app'`.
  - `canChangeAppendOnlyTables(db: Db): Promise<boolean>` in `db/runtime-role.ts`. It is true when `current_user` has `UPDATE` or `DELETE` (`has_table_privilege`) on any table that carries the trigger `append_only_row`.
  - `RuntimeRoleCheck`, provided by `DbModule`, implements `OnApplicationBootstrap`. It races `canChangeAppendOnlyTables` against the timeout from the token `RUNTIME_ROLE_CHECK_TIMEOUT_MS` (default 3000):
    - When the answer is a definite `true`, it throws `Error('The app database role can change append-only tables. Point APP_DATABASE_URL at the role wegweiser_app.')`.
    - When the query fails or times out, it logs the warning `Could not check the database role` and the app starts. An unreachable database must still give 1a's 503 `degraded` on `/api/health`, not a crashed start.
  - The clock:
    - `type Clock = { now(): Date }`, `systemClock`, and the `CLOCK` token in `common/clock.ts`.
    - A global `ClockModule` provides `systemClock`.
  - `createTestApp` gains these options:
    - `dbRole?: 'app' | 'owner'` (default `'app'`). With the default PGlite database, it migrates as the superuser and then runs `SET ROLE wegweiser_app`, unless `'owner'`. A database passed in `options.db` is left as it is.
    - `clock?: Clock`, which overrides `CLOCK`.
    - `mailSender?: MailSender`, which overrides `MAIL_SENDER`. Keep 1b's mechanism if it already has one.
    - It always sets `RUNTIME_ROLE_CHECK_TIMEOUT_MS` to 100, so 1a's test on a hanging database stays well inside Vitest's 5-second limit.
  - `asOwner<T>(db: Db, fn: () => Promise<T>): Promise<T>` in `test/support/db-roles.ts`: `RESET ROLE`, run `fn`, then `SET ROLE wegweiser_app`, also when `fn` throws.
  - `docker/postgres-init/01-app-role.sql`: `CREATE ROLE wegweiser_app WITH LOGIN PASSWORD 'wegweiser_app';`, marked in a comment as a throwaway credential for the local stack.
  - `compose.yaml`:
    - The service `db` mounts `./docker/postgres-init` read-only at `/docker-entrypoint-initdb.d`.
    - The service `app` keeps `DATABASE_URL` (the owner, for the migrations in `CMD`) and gains `APP_DATABASE_URL=postgres://wegweiser_app:wegweiser_app@db:5432/wegweiser`.
  - `.env.example`:
    - `DATABASE_URL`, commented "owner, migrations only".
    - `APP_DATABASE_URL=postgres://wegweiser_app:wegweiser_app@localhost:5432/wegweiser`, commented "the running app".

- [ ] **Step 1: Write the failing tests.**
  - `runtime-role.test.ts`. The probe tables are created with `asOwner` and exist only in the test:
    - "the app role works on normal tables": as the app role, `createUser` (1b) succeeds, and `UPDATE users SET name = 'Max Muster'` on that row succeeds.
    - "an append-only table refuses changes from the app role":
      - Set up as the owner: `create table probe_ledger (id bigint generated always as identity primary key, note text)` and `select wegweiser_make_append_only('probe_ledger')`.
      - As the app role, `INSERT` succeeds, which also proves the sequence grant.
      - `UPDATE`, `DELETE` and `TRUNCATE` fail with `permission denied`.
    - "the trigger stops the owner too": with `asOwner`, `UPDATE probe_ledger …` fails with a message containing `append-only`, and so does `TRUNCATE`.
    - "new tables get the app grants": a table created by the owner after the migration answers `has_table_privilege('wegweiser_app', '<table>', 'DELETE')` with true.
    - "the start refuses a role that can change append-only tables":
      1. Create a PGlite database, migrate it, and make a probe table append-only as the superuser.
      2. `createTestApp({ db })`, still as the superuser, rejects with a message containing `APP_DATABASE_URL`.
      3. After `SET ROLE wegweiser_app` on the same database, `createTestApp({ db })` starts.
    - "starts when the check cannot reach the database": with 1a's failing database (`execute` rejects) and with its hanging one, `createTestApp({ db })` starts, and `/api/health` answers 503. 1a's health tests keep passing unchanged.
  - `config.test.ts`:
    - "reads the app's connection from APP_DATABASE_URL": with both variables set, `databaseUrl` is the value of `APP_DATABASE_URL`.
    - "does not fall back to DATABASE_URL": only `DATABASE_URL` (plus 1b's required values) throws a message containing `APP_DATABASE_URL`.
    - "migrations read only DATABASE_URL": `readMigrationConfig({ DATABASE_URL: 'postgres://o:p@h/d' })` gives that URL. `readMigrationConfig({ DATABASE_URL: 'mysql://u:secret@h/d' })` throws a message containing `DATABASE_URL` and not `secret`.
    - 1a's "names a missing variable" now expects `APP_DATABASE_URL`.
- [ ] **Step 2: Run the tests.** `pnpm --filter @wegweiser/api test`. Expected: FAIL.
- [ ] **Step 3: Implement** the migration, the configuration split, the check, the clock, the test-app options and the compose changes.
  - If PGlite cannot `SET ROLE`, **stop and ask Alex**. The fallback is to check the grants with `has_table_privilege('wegweiser_app', …)` instead of running tests as the role, which proves less.
  - Every other test of 1a and 1b must still pass as the app role.
- [ ] **Step 4: Run the checks.**
  - `pnpm --filter @wegweiser/api test && vp check --deny-warnings`. Expected: PASS.
  - `docker compose down -v && docker compose up --build --wait`, then `docker compose exec db psql -U wegweiser -c "select rolcanlogin from pg_roles where rolname = 'wegweiser_app'"`. Expected: `t`, and `/api/health` answers `ok`.
- [ ] **Step 5: Commit.** `feat(api): add runtime role and append-only guard`

### Task 3: Audit history and the people hooks

**Files:**
- Create:
  - `apps/api/src/db/audit-tables.ts`, `apps/api/src/db/audit.ts`
  - `apps/api/src/audit/audit-actions.ts`, `apps/api/src/audit/audit.controller.ts`, `apps/api/src/audit/audit.module.ts`
  - the generated migration (`db:generate --name=audit`) and the custom migration `<n>_audit_append_only.sql` with `select wegweiser_make_append_only('audit_entries');`
- Modify: `apps/api/src/db/schema.ts`, `apps/api/src/db/client.ts`, `apps/api/src/db/users-repository.ts`, `apps/api/src/users/users.service.ts`, `apps/api/src/app.module.ts`
- Test: `apps/api/test/audit.test.ts`, `apps/api/test/audit-people.test.ts`, `apps/api/test/audit-source.test.ts`

**Interfaces:**
- Consumes: `asOwner`, `createTestApp` (Task 2); `AUDIT_DATA_SCHEMAS`, `auditListResponseSchema`, `auditListQuerySchema`, `AUDIT_PAGE_SIZE` (Task 1); `UsersService`, `UsersRepository`, `@RequireAppPermission`, `@CurrentPrincipal`, `hasAppPermission`, `createUser`, `signInAs` (1b).
- Produces:
  - In `db/client.ts`:
    - `type DbTransaction = Parameters<Parameters<Db['transaction']>[0]>[0]`
    - `type DbExecutor = Db | DbTransaction`
  - `UsersRepository.transaction(fn)` hands `fn` the Drizzle transaction as a `DbExecutor`. If 1b hands over a bound repository instead, give it a `tx: DbExecutor` property.
  - The table `audit_entries`:
    - `id` (bigint, identity, primary key)
    - `occurred_at` (timestamptz, not null, default `now()`)
    - `actor_id` (uuid, references `users.id`, nullable)
    - `action` (text)
    - `subject_type` (text), `subject_id` (text)
    - `project_id` (uuid, nullable, no reference until stage 2)
    - `data` (jsonb, not null, default `{}`)
    - `reason` (text, nullable)
    - `corrects_id` (bigint, references `audit_entries.id`, nullable)
    - check `corrects_id is null or reason is not null`
    - index (`subject_type`, `subject_id`, `id` desc)
  - `appendAudit<A extends AuditAction>(tx: DbExecutor, entry: { actorId: string | null; action: A; subject: { type: string; id: string }; projectId?: string | null; data: AuditData<A>; reason?: string | null; correctsId?: string | null }): Promise<string>` in `db/audit.ts`. It validates `data` with `AUDIT_DATA_SCHEMAS[action]` and returns the new id. It throws `Error('A correction needs a reason')` when `correctsId` is set without a reason.
  - `listPeopleAudit(db: Db, input: { before?: string; limit: number }): Promise<AuditEntry[]>` in `db/audit.ts`:
    - entries with `subject_type = 'user'`, newest first
    - the actor's and the subject's current `users.name` joined in
  - `AUDIT_AMOUNT_FIELDS: { [A in AuditAction]: readonly string[] }` in `audit/audit-actions.ts`, all empty in 1c.
  - `redactAmounts(data: Record<string, unknown>, fields: readonly string[], canReadAmounts: boolean): Record<string, unknown>` in `audit/audit-actions.ts`.
  - `GET /api/audit/people` (`@RequireAppPermission('users.manage')`, query `auditListQuerySchema`):
    - answers `AuditListResponse` with up to `AUDIT_PAGE_SIZE` entries
    - `nextBefore` is the last id when the page is full, otherwise `null`
    - `data` goes through `redactAmounts` with `hasAppPermission(principal.roles, 'amounts.read')`
  - Each `UsersService` method writes in its transaction, after its change:

| Method | Action | Actor | Data |
|---|---|---|---|
| `invite` | `user.invited` | the admin | `{ roles }` |
| `inviteFirstAdmin` | `user.invited` | `null` | `{ roles: ['admin', 'board'] }` |
| `setRoles` | `user.roles_changed` | the admin | `{ before, after }`, both in `ROLES` order; no entry when nothing changed |
| `resetAccess` | `user.access_reset` | the admin | `{}` |
| `deactivate` | `user.deactivated` | the admin | `{}` |
| `reactivate` | `user.reactivated` | the admin | `{}` |

  The subject is always `{ type: 'user', id: userId }`.

- [ ] **Step 1: Write the failing tests.**
  - `audit.test.ts`:
    - "appends with database time and rising ids": two appends give ids in ascending order, and `occurred_at` is set.
    - "refuses data that does not match the action": it throws, and no row exists.
    - "a correction needs a reason": `correctsId` without a reason throws; with `reason: 'Falsche Rolle eingetragen'` it is stored.
    - "the app role cannot change entries": `UPDATE` and `DELETE` on `audit_entries` fail with `permission denied`.
    - "the owner cannot change entries either": with `asOwner`, `UPDATE` fails with `append-only`.
    - "drops amount fields without amounts.read": `redactAmounts({ amount: 1200, note: 'Angebot' }, ['amount'], false)` gives `{ note: 'Angebot' }`; with `true` it is unchanged.
  - `audit-people.test.ts`, with an Admin "Erika Beispiel" (roles `admin` and `board`, with a passkey) as the actor:
    - "an invitation is recorded": after `POST /api/users` for Max Muster with `['property_management']`, the first entry of `GET /api/audit/people` has:
      - `action: 'user.invited'`
      - `actor.name: 'Erika Beispiel'`
      - `subject.name: 'Max Muster'`
      - `data: { roles: ['property_management'] }`
    - "a role change records before and after": `data` is `{ before: ['property_management'], after: ['board'] }`.
    - "an unchanged role list records nothing": the same roles again give 204 and no new entry.
    - "a refused change records nothing": the 409 `last_admin` case adds no entry.
    - "a change without its entry is rolled back": after `asOwner` runs `REVOKE INSERT ON audit_entries FROM wegweiser_app`, `PUT …/roles` gives 500, and the person's roles are unchanged.
    - "the first admin is recorded without an actor": through `inviteFirstAdmin`, the entry has `actor: null`.
    - "reset, deactivation and reactivation are recorded": three entries, newest first, with the actions `user.reactivated`, `user.deactivated` and `user.access_reset`.
    - "only admins read the history": a Beirat person gets 403 `{ error: 'forbidden' }`.
    - "pages through the history": with 60 entries, the first page has 50 and a `nextBefore`; `?before=<nextBefore>` gives 10 and `nextBefore: null`.
  - `audit-source.test.ts`, which reads every `.ts` file under `apps/api/src`:
    - "only the history module touches the table": `auditEntries` appears only in `db/audit-tables.ts`, `db/audit.ts` and `db/schema.ts`.
    - "no code changes the history": no file matches `/\b(update|delete)\(\s*auditEntries\b/` or `/\b(update|delete\s+from|truncate(\s+table)?)\s+"?audit_entries\b/i`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the table, both migrations, `appendAudit`, `listPeopleAudit`, the redaction, the controller and the hooks in `UsersService`.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && vp check --deny-warnings`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): add append-only audit history`

### Task 4: Notification settings, outbox and texts

**Files:**
- Create:
  - `apps/api/src/db/notification-tables.ts`, `apps/api/src/db/notifications.ts`
  - `apps/api/src/notifications/notification-kinds.ts`, `apps/api/src/notifications/notification-mails.ts`, `apps/api/src/notifications/berlin-time.ts`
  - `apps/api/src/notifications/notification-settings.controller.ts`, `apps/api/src/notifications/notifications.module.ts`
  - the generated migration (`--name=notifications`)
- Modify: `apps/api/src/db/schema.ts`, `apps/api/src/users/users.service.ts`, `apps/api/src/app.module.ts`
- Test: `apps/api/test/notification-settings.test.ts`, `apps/api/test/notify.test.ts`, `apps/api/test/notification-mails.test.ts`

**Interfaces:**
- Consumes: `DbExecutor`, `appendAudit` (Task 3); `NOTIFICATION_MODES`, `DEFAULT_NOTIFICATION_MODE`, the settings schemas (Task 1); `ROLES`, `ROLE_LABELS`, `formOfAddress`, `MAIL_SENDER`, `OutgoingMail` (1b).
- Produces:
  - The tables:
    - `notification_settings`:
      - `user_id` (references `users.id`, on delete cascade), `channel` (text, `email`), `category` (text, default `*`)
      - `mode` (text, checked against the modes), `updated_at`
      - primary key (`user_id`, `channel`, `category`)
    - `notifications`:
      - `id` (uuid, default `gen_random_uuid()`)
      - `recipient_id` (references `users.id`), `actor_id` (references `users.id`, nullable)
      - `kind` (text), `subject_type`, `subject_id`, `data` (jsonb)
      - `created_at` (default `now()`), `due_at` (not null, default `now()`)
      - index (`recipient_id`)
    - `notification_deliveries`:
      - `id` (uuid), `notification_id` (references `notifications.id`, on delete cascade), `channel` (text)
      - `status` (`pending`, `sent`, `skipped` or `failed`), `attempts` (int, default 0)
      - `last_attempt_at`, `sent_at`, `created_at`
      - unique (`notification_id`, `channel`), index (`status`, `channel`)
  - `getNotificationMode(db: DbExecutor, userId: string): Promise<NotificationMode>`: the row for channel `email` and category `*`, else `DEFAULT_NOTIFICATION_MODE`.
  - `setNotificationMode(db: DbExecutor, userId: string, mode: NotificationMode): Promise<void>`: an upsert.
  - `notify<K extends NotificationKind>(tx: DbExecutor, input: { actorId: string | null; recipients: readonly string[]; kind: K; subject: { type: string; id: string }; data: NotificationData<K>; now: Date; dueAt?: Date }): Promise<string[]>` in `db/notifications.ts`:
    - It validates `data` with the kind's schema.
    - It sets `created_at` to `now` and `due_at` to `dueAt ?? now`. Callers pass `CLOCK.now()`, so tests never mix database time with the test clock.
    - It removes duplicates, the acting person, and people who are deactivated (or anonymized, Task 7).
    - It creates one notification and one `pending` delivery on `email` per remaining recipient, and returns the notification ids.
  - `NOTIFICATION_KINDS` in `notifications/notification-kinds.ts`, keyed by kind. Each entry has `dataSchema` and `render(data, context: { t: Translator; form: FormOfAddress; locale: Locale }): { subject: string; text: string; path: string }`, which reads its texts from the catalog (keys `notification.<kind>.subject` and `.text`, with the `form` select instead of one row per address). `type NotificationKind`, `type NotificationData<K>`. The 1c kind:

| Kind | Data | Address | Subject | Text | Path |
|---|---|---|---|---|---|
| `roles.changed` | `{ roles: Role[] }` | du | `Deine Rollen in WEGweiser wurden geändert` | `Deine Rollen sind jetzt: {labels}.` | `/` |
| | | Sie | `Ihre Rollen in WEGweiser wurden geändert` | `Ihre Rollen sind jetzt: {labels}.` | `/` |

  `{labels}` are the role names of the recipient's language (`roles.*` keys, multilingual ground Task 2), in `ROLES` order, joined with `, `. The English values of this kind are the subject `Your roles in WEGweiser have changed` and the text `Your roles are now: {labels}.` (no address variant).

  - `notificationMail(input: { name: string; roles: readonly Role[]; locale: Locale; items: readonly { kind: NotificationKind; data: unknown }[]; appOrigin: string; mode: 'immediate' | 'daily'; now: Date }): Promise<Omit<OutgoingMail, 'to'>>` in `notification-mails.ts`. It is async because it gets its translator with `getTranslator(locale)`. The wording below is the German catalog text; the English subjects are `WEGweiser: {n} updates` (several items) and `WEGweiser: Summary of {date}` (daily, `8 January 2027` style).
    - `kind` is `notification` for `immediate` and `digest` for `daily`.
    - The subject:
      - immediate with one item: that item's subject
      - immediate with several items: `WEGweiser: {n} Neuigkeiten`
      - daily: `WEGweiser: Zusammenfassung vom {dd.MM.yyyy}`, with the date in Berlin
    - The text blocks are separated by blank lines:
      1. The greeting: `Hallo {name},` (du) or `Guten Tag {name},` (Sie).
      2. The intro, which is missing for immediate with one item: `Es gibt {n} Neuigkeiten in WEGweiser:` (immediate, several items) or `Das ist neu in WEGweiser:` (daily).
      3. Per item, its text, and on the next line `{appOrigin}{path}`.
      4. `Viele Grüße` / `WEGweiser`.
      5. The footer:

| Address | Mode | Footer |
|---|---|---|
| du | immediate | `Du bekommst diese E-Mail, weil du Benachrichtigungen sofort erhältst. Einstellen kannst du das hier: {appOrigin}/einstellungen` |
| du | daily | `Du bekommst diese E-Mail, weil du einmal täglich eine Zusammenfassung erhältst. Einstellen kannst du das hier: {appOrigin}/einstellungen` |
| Sie | immediate | `Sie bekommen diese E-Mail, weil Sie Benachrichtigungen sofort erhalten. Einstellen können Sie das hier: {appOrigin}/einstellungen` |
| Sie | daily | `Sie bekommen diese E-Mail, weil Sie einmal täglich eine Zusammenfassung erhalten. Einstellen können Sie das hier: {appOrigin}/einstellungen` |

  - `berlinDate(d: Date): string` (`yyyy-MM-dd`) and `berlinHour(d: Date): number` in `berlin-time.ts`, with `Intl.DateTimeFormat` and `timeZone: 'Europe/Berlin'`. `formatBerlinDate` is not redefined here: use the one in `@wegweiser/shared` (`formatBerlinDate(date, locale)`).
  - Add to `notification-mails.test.ts`: "an English recipient gets English text": a recipient with `locale: 'en'` and the roles `['admin', 'board']` gets the subject `Your roles in WEGweiser have changed` and the text containing `Your roles are now: Advisory board, Admin.`; "a digest names the date in the recipient's language": `now: 2027-03-27T23:30:00Z` gives `WEGweiser: Summary of 28 March 2027`.
  - The routes, with the default guard (signed in, setup complete):
    - `GET /api/me/notification-settings` answers `{ email: <mode>, mailEnabled: MAIL_SENDER.enabled }`.
    - `PUT /api/me/notification-settings` (body `notificationSettingsRequestSchema`) answers 204.
  - `UsersService.setRoles` calls `notify(tx, { actorId, recipients: [userId], kind: 'roles.changed', subject: { type: 'user', id: userId }, data: { roles: after }, now: clock.now() })` in its transaction, when the roles changed. Task 6 sends the result.

- [ ] **Step 1: Write the failing tests.**
  - `notification-settings.test.ts`:
    - "defaults to daily": `GET` gives `{ email: 'daily', mailEnabled: false }`.
    - "stores the choice": `PUT { email: 'immediate' }` gives 204, then `GET` gives `immediate`.
    - "reports whether mail is on": with `mailSender: new MemoryMailSender()`, `mailEnabled` is `true`.
    - "refuses an unknown mode": 400 `{ error: 'invalid_request' }`.
    - "needs a session": 401 without a cookie.
  - `notify.test.ts`:
    - "creates one notification and one pending delivery per recipient".
    - "skips the acting person": with `actorId` among the recipients, no row for them.
    - "skips deactivated people".
    - "refuses data that does not match the kind": `roles.changed` with `{ roles: ['mayor'] }` throws.
    - "a role change notifies the person": the admin changes Max's roles to `['board']`, and Max has one `roles.changed` notification with `data: { roles: ['board'] }`.
    - "changing one's own roles notifies nobody".
    - "a refused role change leaves no notification": the 409 `last_admin` case.
  - `notification-mails.test.ts`:
    - "an immediate mail to the board uses du": for Erika Beispiel with `['admin', 'board']` and one item:
      - the subject is `Deine Rollen in WEGweiser wurden geändert`
      - the text starts with `Hallo Erika Beispiel,` and contains `Deine Rollen sind jetzt: Beirat, Admin.` followed by the line `http://localhost:3000/`
      - the text ends with the du footer for immediate
      - `kind` is `notification`
    - "an immediate mail to the management uses Sie": `Guten Tag Max Muster,` and the Sie footer.
    - "several items get a counting subject": two items give `WEGweiser: 2 Neuigkeiten` and the intro `Es gibt 2 Neuigkeiten in WEGweiser:`.
    - "a digest names the Berlin date": `now: 2027-03-27T23:30:00Z` gives `WEGweiser: Zusammenfassung vom 28.03.2027`, and `kind` is `digest`.
    - "every subject has at least 10 characters": for every kind and both addresses, and for both fixed subjects.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the tables, the migration, `notify`, the kinds, the mail texts, the time helpers, the controller and the call in `setRoles`.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && vp check --deny-warnings && pnpm cspell`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): add notification settings and outbox`

### Task 5: Scaleway mail sender

**Files:**
- Create:
  - `apps/api/src/mail/scaleway-mail-sender.ts`, `apps/api/src/mail/text-to-html.ts`, `apps/api/src/mail/mail-send-error.ts`
  - `apps/api/src/cli/send-test-mail.ts`
- Modify: `apps/api/src/mail/mail-sender.ts`, `apps/api/src/mail/mail.module.ts`, `apps/api/test/support/memory-mail-sender.ts`, `apps/api/src/config.ts`, `.env.example`, `apps/api/package.json` (script `mail:test`: `node dist/cli/send-test-mail.js`)
- Test: `apps/api/test/scaleway-mail-sender.test.ts`, `apps/api/test/text-to-html.test.ts`, `apps/api/test/send-test-mail.test.ts`, `apps/api/test/config.test.ts` (extended)

**Interfaces:**
- Consumes: `MailSender`, `OutgoingMail`, `MAIL_SENDER`, `DisabledMailSender`, `MemoryMailSender` (1b); `readConfig` (Task 2).
- Produces:
  - `OutgoingMail.kind` gains `'notification' | 'digest' | 'test'`, and `OutgoingMail` gains `locale: Locale` (set by `accessMail`, `notificationMail` and the test mail; the multilingual ground leaves it out, this plan adds it where `textToHtml` needs it).
  - `MailSender.send(mail: OutgoingMail, options?: { signal?: AbortSignal }): Promise<void>`.
  - `MailSendError extends Error`, with `status: number | null` (`null` for a network error or a timeout) and the message `Mail delivery failed (status {status or 'none'})`.
  - `AppConfig.mail: { from: string; scaleway: { secretKey: string; projectId: string } } | null`:
    - read from `MAIL_FROM` (an e-mail address), `SCALEWAY_SECRET_KEY` and `SCALEWAY_PROJECT_ID` (a uuid)
    - all three or none
    - an error names all three and never a value
  - `SCALEWAY_REGION = 'fr-par'` (the EU decision on #48, not configurable).
  - `ScalewayMailSender`, constructed with `(config: { from: string; secretKey: string; projectId: string }, fetchFn: typeof fetch = fetch)`:
    - `enabled` is `true`.
    - `send` calls `fetchFn` with `POST https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails`.
    - The headers are `X-Auth-Token: <secretKey>` and `Content-Type: application/json`.
    - The JSON body is `{ from: { email: from, name: 'WEGweiser' }, to: [{ email: mail.to }], subject, text, html: textToHtml(text), project_id: projectId }`.
    - The signal is `AbortSignal.any` of `options.signal` (when given) and `AbortSignal.timeout(10_000)`.
    - Any non-2xx answer throws `MailSendError(status)`, and the answer's body is never read into the error. An abort or a network error throws `MailSendError(null)`.
  - `textToHtml(text: string, locale: Locale): string`:
    - It escapes `&`, `<`, `>`, `"` and `'`.
    - Each block between blank lines becomes a `<p>`, and a single line break inside a block becomes `<br>`.
    - The result is wrapped in `<!DOCTYPE html><html lang="{locale}"><body>…</body></html>`, with no styles, no images and no links added. Add the test "marks the language of the mail" (`'en'` gives `<html lang="en">`).
  - `MailModule` binds `ScalewayMailSender` when `config.mail` is set, otherwise `DisabledMailSender`. `MemoryMailSender.send` accepts the new options.
  - `runSendTestMail(app: INestApplicationContext, argv: string[], print: (line: string) => void): Promise<number>`, an operator tool with English output:
    - It reads `--to`.
    - When mail is on, it sends kind `test` in `DEFAULT_LOCALE` with the German catalog values (keys `notification.test.subject` and `notification.test.text`) of the subject `WEGweiser: Testnachricht` and the text `Diese E-Mail prüft den Versand von WEGweiser. Es ist nichts weiter zu tun.`
    - It prints `Sent.` and returns 0.
    - It returns 1 with `Mail is not configured.`, with the `MailSendError` message, or with a usage line naming `--to`.
    - Run directly, it works like 1b's first-admin command.

- [ ] **Step 1: Write the failing tests.**
  - `scaleway-mail-sender.test.ts`, with a stub `fetchFn` that records its calls:
    - "sends to Scaleway's EU endpoint": the URL, the method, both headers and the parsed JSON body equal the values above for `{ to: 'max@example.org', subject: 'WEGweiser: Testnachricht', text: 'Zeile eins', kind: 'test' }` and the from address `noreply@example.org`.
    - "sends an HTML twin of the text": the body's `html` equals `textToHtml('Zeile eins')`.
    - "reports a refused mail without its content": the stub answers 400 with a body containing `max@example.org`. It rejects with `MailSendError`, `status` is 400, and the message contains neither `max@example.org` nor the subject.
    - "gives up when the caller's time is up": a stub that waits until its signal aborts, with `{ signal: AbortSignal.timeout(50) }`, rejects with `status: null`.
    - "is bound when the configuration is complete": `app.get(MAIL_SENDER)` is a `ScalewayMailSender` with `config.mail` set, and `enabled` is `false` without it.
  - `text-to-html.test.ts`:
    - "escapes markup": `<b>&"'` becomes `&lt;b&gt;&amp;&quot;&#39;`.
    - "keeps paragraphs and lines": `'a\nb\n\nc'` gives `<p>a<br>b</p><p>c</p>` inside the wrapper.
  - `config.test.ts`:
    - "needs all three mail values": only `SCALEWAY_SECRET_KEY` (value `geheimer-schluessel`) throws a message naming `MAIL_FROM`, `SCALEWAY_PROJECT_ID` and `SCALEWAY_SECRET_KEY`, and not the value.
    - "reads the mail configuration": all three give `mail`; none gives `mail: null`.
  - `send-test-mail.test.ts`:
    - "sends a test mail": with `mailSender: new MemoryMailSender()`, `['--to', 'erika@example.org']` returns 0, and one mail of kind `test` went out.
    - "says when mail is off": it returns 1 and prints `Mail is not configured.`
    - "explains a missing address": `[]` returns 1, and the output names `--to`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the sender, the error, `textToHtml`, the binding, the configuration and the command.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && pnpm --filter @wegweiser/api build && vp check --deny-warnings`. Expected: PASS, and `apps/api/dist/cli/send-test-mail.js` exists.
- [ ] **Step 5: Commit.** `feat(api): send mail through scaleway`

### Task 6: Sending notifications: immediate, retry and digest

**Files:**
- Create:
  - `apps/api/src/notifications/notification-dispatcher.ts`
  - `apps/api/src/db/notification-delivery.ts`
  - `apps/api/test/support/mail-senders.ts`
  - the generated migration (`--name=notification_digests`)
- Modify: `apps/api/src/db/notification-tables.ts`, `apps/api/src/notifications/berlin-time.ts`, `apps/api/src/users/users.service.ts`, `apps/api/src/notifications/notifications.module.ts`, `apps/api/test/support/test-app.ts` (`MAIL_SEND_BUDGET_MS`)
- Test: `apps/api/test/dispatch-immediate.test.ts`, `apps/api/test/dispatch-retry.test.ts`, `apps/api/test/dispatch-digest.test.ts`

**Interfaces:**
- Consumes: `notify`, `getNotificationMode`, `setNotificationMode`, `notificationMail`, `berlinDate`, `berlinHour` (Task 4); `MailSendError`, `MAIL_SENDER` (Task 5); `CLOCK` (Task 2).
- Produces:
  - The table `notification_digests`: `user_id` (references `users.id`, on delete cascade), `local_date` (date), `created_at`. Primary key (`user_id`, `local_date`). It is the claim that keeps a digest to one a day.
  - Constants:
    - `MAX_DELIVERY_ATTEMPTS = 5`
    - `MAIL_SEND_BUDGET_MS`, an injection token with the default 4000; `createTestApp` sets it to 200
    - `RETRY_MIN_AGE_SECONDS = 60`
    - `DIGEST_LOCAL_HOUR = 7`
    - `DISPATCH_BATCH = 200`
  - `NotificationDispatcher` (injectable; `DB`, `MAIL_SENDER`, `APP_CONFIG`, `CLOCK`) has three methods. Each groups the deliveries per recipient and sends one mail per recipient.
    - `sendNow(notificationIds: readonly string[]): Promise<void>`. It never throws.
      - It loads the pending `email` deliveries of these notifications.
      - It sends the mails of `immediate` recipients in parallel under one `AbortSignal.timeout(MAIL_SEND_BUDGET_MS)`.
      - It leaves `daily` recipients pending.
    - `retry(): Promise<{ sent: number; skipped: number; failed: number }>`. It handles up to `DISPATCH_BATCH` pending deliveries that meet all of these:
      - `due_at <= now`
      - `created_at <= now − RETRY_MIN_AGE_SECONDS`, which leaves fresh ones to the request that created them
      - the recipient is in `immediate` mode, or must be skipped
    - `digest(): Promise<{ sent: number; skipped: number; failed: number }>`. It does nothing while `berlinHour(now) < DIGEST_LOCAL_HOUR`. Otherwise, for each person in `daily` mode with due pending deliveries:
      1. It inserts the claim (`user_id`, `berlinDate(now)`) with `on conflict do nothing`, and skips the person when no row was inserted.
      2. It sends one digest with all their pending deliveries due before today's 07:00 in Berlin (`berlinDigestCutoff(now)`). Later ones wait for tomorrow, so the mail never covers more than "um 7 Uhr" promises.
      3. When sending fails, it deletes the claim again, so a later run that day can try.
  - Rules shared by all three:
    - A delivery is marked `skipped` at sending time when any of these holds:
      - the mode is `off`
      - the recipient is deactivated or anonymized
      - `MAIL_SENDER.enabled` is false
    - A success sets `sent`, `sent_at` and `attempts + 1`.
    - A failure sets `attempts + 1` and `last_attempt_at`, and sets `failed` once `attempts` reaches `MAX_DELIVERY_ATTEMPTS`.
    - A failure is logged as `Notification delivery failed (status N)`, never with an address.
    - The address and the name come from the recipient's current roles and name.
  - `UsersService.setRoles` awaits `dispatcher.sendNow(ids)` after its transaction has committed, before it returns. Later stages call `sendNow` the same way after their own transactions.
  - Access mails from 1b, now that a real sender can fail:
    - `invite`, `resetAccess` and `reactivate` send their access mail only after the commit, with `AbortSignal.timeout(MAIL_SEND_BUDGET_MS)`.
    - A `MailSendError` gives `mailSent: false`, logged with the status only. The invitation stays, and the link is returned as always.
  - `berlinDigestCutoff(now: Date): Date` in `berlin-time.ts`: the instant of 07:00 in Berlin on the Berlin date of `now`.
  - Test senders in `test/support/mail-senders.ts`:
    - `failingMailSender(status: number | null): MailSender`: `enabled`, and `send` always rejects with `MailSendError(status)`.
    - `hangingMailSender(): MailSender`: `enabled`, and `send` settles only when its signal aborts.

- [ ] **Step 1: Write the failing tests.**
  - `dispatch-immediate.test.ts`. The admin changes Max's roles through `PUT /api/users/:id/roles`:
    - "sends at once in immediate mode": Max set to `immediate`. When the answer arrives, the `MemoryMailSender` holds one mail to `max@example.org` with the subject `Ihre Rollen in WEGweiser wurden geändert`, and the delivery is `sent`.
    - "leaves it for the digest in daily mode": no mail; the delivery is `pending` with 0 attempts.
    - "skips it in off mode": no mail; the delivery is `skipped`.
    - "a hanging mail service does not hold up the change": with `hangingMailSender()` (and the test budget of 200 ms), the answer is 204 within 2 seconds, the roles are changed, and the delivery is `pending` with 1 attempt.
    - "an invitation survives a failing mail service": with `failingMailSender(503)`, `POST /api/users` gives 201 with the link and `mailSent: false`, and the person is in the list.
    - "an invitation survives a hanging mail service": with `hangingMailSender()`, `POST /api/users` gives 201 within 2 seconds with `mailSent: false`.
    - "no access mail before the commit": with a `MemoryMailSender`, a refused invitation (409 `email_taken`) sends no mail.
    - "a failing mail service does not undo the change": with `failingMailSender(500)`, the answer is 204, the roles are changed, and the delivery is `pending` with 1 attempt.
    - "without a mail service nothing piles up": with `DisabledMailSender`, the delivery is `skipped`.
  - `dispatch-retry.test.ts`, with a test clock:
    - "sends a waiting delivery": a pending delivery with 1 attempt, created 5 minutes ago, is `sent` after `retry()`.
    - "gives up after five attempts": 4 attempts and `failingMailSender(503)` give `failed` with 5 attempts; the next `retry()` does not touch it.
    - "skips people deactivated after the notification was created": Max is notified, then deactivated. `retry()` sends nothing and marks the delivery `skipped`.
    - "sends one mail per person": three pending deliveries for Max give one mail with the subject `WEGweiser: 3 Neuigkeiten`.
    - "waits for the due date": a delivery with `due_at` tomorrow is untouched.
    - "leaves fresh deliveries to their request": a delivery created 10 seconds ago is untouched.
    - "picks up a person who switched to immediate": a pending delivery of a `daily` person who switches to `immediate` is sent by `retry()`.
  - `dispatch-digest.test.ts`, Max in `daily` mode with two pending deliveries:
    - "sends nothing before 7 in Berlin": at `2027-01-15T05:00:00Z` (06:00 in Berlin), there is no mail.
    - "sends at 7 in winter": at `2027-01-15T06:00:00Z`, one mail with the subject `WEGweiser: Zusammenfassung vom 15.01.2027`, and both deliveries are `sent`.
    - "sends at 7 in summer, once": at `2027-07-15T05:00:00Z`, one mail; a second run at `06:00:00Z` the same day sends nothing.
    - "keeps 7 on the days the clocks change": `2027-03-28T05:00:00Z` sends. `2027-10-31T05:00:00Z` sends nothing, because it is 06:00 in Berlin, and `2027-10-31T06:00:00Z` sends.
    - "a doubled run sends one digest": two `digest()` calls at the same time give one mail.
    - "sends no empty digest": a `daily` person without pending deliveries gets no mail.
    - "keeps later items for tomorrow": in summer, a delivery created at `2027-07-15T05:30:00Z` (07:30 in Berlin) is not in the 06:00Z digest of that day and stays `pending`.
    - "tries a failed digest again the same day": in summer, `05:00Z` with `failingMailSender(503)`, then `06:00Z` with a working sender, gives one mail.
    - "leaves immediate and off people alone": their pending deliveries are not part of a digest.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the table, the dispatcher and the call in `setRoles`.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && vp check --deny-warnings`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): send notifications`

### Task 7: Retention rules and anonymization

**Files:**
- Create:
  - `apps/api/src/retention/retention-rules.ts`, `apps/api/src/retention/retention.service.ts`, `apps/api/src/retention/retention.module.ts`
  - `apps/api/src/db/retention.ts`
  - the generated migration (`--name=anonymized_at`)
- Modify: `apps/api/src/db/auth-tables.ts` (`users.anonymizedAt`), `apps/api/src/db/users-repository.ts`, `apps/api/src/db/notifications.ts`, `apps/api/src/users/users.service.ts`, `apps/api/src/users/users.controller.ts`
- Test: `apps/api/test/anonymize.test.ts`, `apps/api/test/retention.test.ts`

**Interfaces:**
- Consumes: `appendAudit`, `listPeopleAudit` (Task 3); `notify` (Task 4); `CLOCK` (Task 2); `anonymizeRequestSchema` (Task 1); `UsersService`, `UsersRepository` (1b).
- Produces:
  - `users.anonymized_at` (timestamptz, nullable).
  - `ANONYMIZED_NAME = '[anonymized]'` (a technical marker in the database, never shown: the history API answers `name: null` for an anonymized person, as subject or as actor, and the web app shows the key `audit.deletedPerson`, German `Gelöschte Person`), `AUTO_ANONYMIZE_REASON = 'retention.deactivated_3_years'` (a code, not a text: the web app maps it to the key `audit.reason.deactivated3Years`; a reason an admin typed is shown as typed) and `anonymizedEmail(userId: string): string` = `geloescht-${userId}@anonymized.invalid`. The `.invalid` domain never receives mail, and the id keeps the address unique.
  - `UsersService.anonymize(actorId: string | null, userId: string, reason: string): Promise<void>`, in one transaction:
    - An unknown or already anonymized person gives 404 `not_found`; a person who is not deactivated gives 409 `not_deactivated`.
    - It sets these values on `users`:
      - `name` to `ANONYMIZED_NAME` and `email` to `anonymizedEmail(id)`
      - `image` to null
      - `email_verified` and `two_factor_enabled` to false
      - `anonymized_at` to now
    - It deletes the person's rows in `accounts`, `passkeys`, `two_factors`, `sessions`, `user_roles`, `invitations` (their own), `notification_settings` and `notifications` (as recipient; the deliveries cascade).
    - It keeps the `users` row and every audit entry.
    - It appends `user.anonymized` with the reason.
  - The people list (`GET /api/users`) leaves anonymized people out. `setRoles`, `resetAccess`, `deactivate`, `reactivate` and `anonymize` treat them as unknown (404). `notify` skips them.
  - `POST /api/users/:id/anonymize` (`@RequireAppPermission('users.manage')`, body `anonymizeRequestSchema`) answers 204.
  - `RETENTION_RULES: readonly RetentionRule[]`, with `RetentionRule = { name: string; run(ctx: { db: Db; now: Date; users: UsersService }): Promise<number> }`. A rule that deletes rows runs as one transaction. `deactivatedPeople` calls `UsersService.anonymize`, which uses one transaction per person:

| Name | Deletes or changes | Period |
|---|---|---|
| `notifications` | notifications created before the period with no `pending` delivery (deliveries cascade) | 90 days |
| `notificationDigests` | digest claims older than the period | 90 days |
| `invitations` | invitations whose earliest of `used_at`, `revoked_at` and `expires_at` lies more than the period back | 30 days |
| `expiredSignInData` | `sessions` and `verifications` whose `expires_at` lies more than the period back | 1 day |
| `deactivatedPeople` | anonymizes up to 50 people per run whose `deactivated_at` lies more than the period back and who are not anonymized, through `UsersService.anonymize(null, id, AUTO_ANONYMIZE_REASON)` | 3 years (#50) |

  Task 8 adds the rule `jobRuns`.

  - `RetentionService.run(): Promise<Record<string, number>>`: it runs the rules one after the other, with `CLOCK.now()`, and returns the count per rule name.

- [ ] **Step 1: Write the failing tests.**
  - `anonymize.test.ts`, with Paula Probe deactivated, who has a passkey, a session, a setting and a notification:
    - "anonymizes a deactivated person": `POST …/anonymize` with `{ reason: 'Löschantrag vom 03.02.2027' }` gives 204.
      - The `users` row keeps its id and has the name `ANONYMIZED_NAME`, the e-mail `geloescht-<id>@anonymized.invalid` and no image.
      - The eight tables listed above have no row for her.
    - "keeps the history": the earlier `user.invited` entry is unchanged in its `data`. `GET /api/audit/people` shows `subject.name: null` for it (and `actor.name: null` for her own entries), and the newest entry is `user.anonymized` with the reason.
    - "refuses an active person": 409 `{ error: 'not_deactivated' }`.
    - "an anonymized person is gone": the list leaves her out, and `POST …/reactivate` gives 404 `{ error: 'not_found' }`.
    - "needs a reason": `{ reason: '' }` gives 400 `{ error: 'invalid_request' }`.
    - "only admins": a Beirat person gets 403.
    - "frees the address": a new invitation for Paula's old address gives 201.
  - `retention.test.ts`, with a test clock at `2027-06-01T03:00:00Z`:
    - "deletes old finished notifications": a `sent` notification created 91 days ago is gone, together with its delivery. A `sent` one from 89 days ago and a `pending` one from 91 days ago stay.
    - "deletes old invitations": used 31 days ago, revoked 31 days ago and expired 31 days ago are gone. Used 29 days ago and an open, valid one stay.
    - "deletes expired sign-in data": a session and a verification that expired 2 days ago are gone; one that expires tomorrow stays.
    - "anonymizes people deactivated more than three years ago": deactivated on `2024-05-31` is anonymized, with `actor: null` and the reason above. Deactivated on `2024-06-02` and an active person stay.
    - "never touches the history": the number of `audit_entries` only grows, by one per anonymized person.
    - "a second run finds nothing": every count is 0.
    - "counts per rule": the result has one key per rule.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the column, the migration, `anonymize`, the route, the list filter, the rules and the service.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && vp check --deny-warnings`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): add retention rules and anonymization`

### Task 8: Job registry, runner, endpoint and schedulers

**Files:**
- Create:
  - `apps/api/src/jobs/job-registry.ts`, `apps/api/src/jobs/job-runner.ts`, `apps/api/src/jobs/jobs.controller.ts`, `apps/api/src/jobs/internal-scheduler.ts`, `apps/api/src/jobs/jobs.module.ts`
  - `apps/api/src/db/job-tables.ts`, `apps/api/src/db/jobs.ts`
  - the generated migration (`--name=jobs`)
- Modify:
  - `pnpm-workspace.yaml` (catalog `croner`), `apps/api/package.json`
  - `apps/api/src/config.ts`, `apps/api/src/retention/retention-rules.ts`, `apps/api/src/app.module.ts`
  - `apps/api/vercel.json`, `compose.yaml`, `.env.example`
- Test: `apps/api/test/jobs.test.ts`, `apps/api/test/job-registry.test.ts`, `apps/api/test/internal-scheduler.test.ts`, `apps/api/test/vercel-config.test.ts` (extended), `apps/api/test/config.test.ts` (extended), `apps/api/test/retention.test.ts` (extended)

**Interfaces:**
- Consumes: `NotificationDispatcher.retry`, `NotificationDispatcher.digest` (Task 6); `RetentionService.run`, `RETENTION_RULES` (Task 7); `CLOCK` (Task 2); `@Public()`, `ApiCodeException` (1b).
- Produces:
  - `JOBS` in `job-registry.ts`, plain data, also read by the Vercel test:

| Name | Schedule (UTC) | Handler |
|---|---|---|
| `notifications-retry` | `0 */2 * * *` | `NotificationDispatcher.retry` |
| `notifications-digest` | `0 5,6 * * *` | `NotificationDispatcher.digest` |
| `retention` | `0 2 * * *` | `RetentionService.run` |

  - `type JobName`.
  - `MAX_DAILY_WAKE_UPS = 16`. Each run keeps Neon awake for about 5 minutes, so 16 a day cost about 10 CU-hours a month of the 100 included. The schedule above uses 13: the even hours plus 05:00. Retention at 02:00 and the digest at 06:00 share hours with the retry job.
  - `dailyWakeUps(jobs: readonly { schedule: string }[]): string[]`: the distinct `HH:MM` times a day. It supports a single minute; an hour field of `*`, `*/n`, a list or a single number; and `*` in the three day fields. It throws on anything else.
  - The tables:
    - `job_runs`: `id` (bigint, identity), `job`, `trigger` (`http` or `internal`), `started_at`, `finished_at`, `status` (`running`, `succeeded` or `failed`), `counts` (jsonb); index (`job`, `started_at` desc).
    - `job_leases`: `job` (primary key), `holder` (uuid), `expires_at`. Retention never deletes leases.
  - `JOB_LEASE_MINUTES = 15`, longer than Vercel's longest function run of 800 seconds.
  - `tryTakeLease(db: Db, job: string, holder: string, now: Date): Promise<boolean>`: one `insert … on conflict (job) do update set holder = excluded.holder, expires_at = excluded.expires_at where job_leases.expires_at <= $now returning holder`.
  - `releaseLease(db: Db, job: string, holder: string, now: Date): Promise<void>`: sets `expires_at = now` for this holder.
  - `JobRunner.run(name: JobName, trigger: 'http' | 'internal'): Promise<{ status: 'succeeded' | 'skipped' | 'failed'; counts: Record<string, number> }>`:
    - Without the lease, it returns `skipped` and writes no run.
    - Otherwise it records the run, calls the handler and records the result.
    - On an error, it records `failed` and logs `Job <name> failed (<error.name>)`.
    - It always releases the lease.
  - `GET /api/jobs/:name` (`JobsController`). It is `@Public()`, with the comment "Called by Vercel Cron and authenticated by CRON_SECRET instead of a session." It checks in this order:
    1. Without a configured `cronSecret`, it answers 404 `not_found`.
    2. Unless `Authorization` equals `Bearer <cronSecret>`, compared with `timingSafeEqual` on the SHA-256 digests of both, it answers 401 `unauthenticated`.
    3. An unknown name gives 404 `not_found`.
    4. A run that succeeded or was skipped gives 200 `{ job, status, counts }`; a failed run gives 500 `internal_error`.
  - Configuration:
    - `AppConfig.cronSecret: string | null` from `CRON_SECRET` (at least 32 characters when set).
    - `AppConfig.scheduler: 'internal' | 'off'` from `SCHEDULER` (default `off`).
  - `InternalScheduler` (`OnApplicationBootstrap`, `OnApplicationShutdown`):
    - When `scheduler` is `internal`, it creates one `new Cron(job.schedule, { timezone: 'UTC', protect: true, name: job.name }, () => runner.run(job.name, 'internal'))` per job.
    - `scheduled(): { name: JobName; pattern: string }[]` lists them for tests.
    - Shutdown stops all of them.
  - `apps/api/vercel.json` gains `crons`: one `{ path: '/api/jobs/<name>', schedule }` per job, in registry order.
  - `compose.yaml`, service `app`: `SCHEDULER=internal` and `CRON_SECRET=local-cron-secret-for-the-compose-stack-only`, marked as a local value. `.env.example` lists `CRON_SECRET` and `SCHEDULER` with comments.
  - `RETENTION_RULES` gains `jobRuns`: runs that started more than 90 days ago.

- [ ] **Step 1: Write the failing tests.**
  - `job-registry.test.ts`:
    - "each job runs at most once an hour": every schedule's minute field is a single number.
    - "the jobs wake the database at most 16 times a day": `dailyWakeUps(JOBS).length` is 13, and at most `MAX_DAILY_WAKE_UPS`.
    - "counts shared times once": `dailyWakeUps([{ schedule: '0 2 * * *' }, { schedule: '0 */2 * * *' }])` has 12 entries.
    - "only daily patterns": `dailyWakeUps([{ schedule: '0 2 * * 1' }])` throws.
    - "every job has a handler": with the test app, `JobRunner.run` accepts every name in `JOBS`.
  - `jobs.test.ts`, with `cronSecret` set to a 40-character test value:
    - "runs a job with the right secret": `GET /api/jobs/retention` with `Authorization: Bearer <secret>` gives 200 `{ job: 'retention', status: 'succeeded', counts }`, and `job_runs` has a `succeeded` row with `trigger: 'http'`.
    - "refuses a missing or wrong secret": no header, `Bearer wrong` and the bare secret without `Bearer ` each give 401 `{ error: 'unauthenticated' }`.
    - "answers 404 for an unknown job".
    - "is off without a secret": with `cronSecret: null`, the right header gives 404.
    - "skips while another run holds the lease": with a lease taken by another holder until tomorrow, the answer is `status: 'skipped'`, and no run is recorded.
    - "takes over an expired lease": a lease that expired a minute ago, and the run succeeds.
    - "records a failed run and frees the lease": with `RetentionService.run` overridden to throw, the answer is 500 `{ error: 'internal_error' }`, the run is `failed`, and a next call can take the lease.
  - `internal-scheduler.test.ts`:
    - "schedules every job in UTC when switched on": with `scheduler: 'internal'`, `scheduled()` equals the names and schedules of `JOBS`.
    - "schedules nothing by default".
    - "a triggered job goes through the runner": `trigger()` on the retention cron gives a `job_runs` row with `trigger: 'internal'`.
    - "stops on shutdown": after `app.close()`, every cron reports `isStopped()`.
  - `vercel-config.test.ts`: "schedules exactly the registered jobs": `crons` equals `JOBS.map(({ name, schedule }) => ({ path: '/api/jobs/' + name, schedule }))`.
  - `config.test.ts`:
    - "refuses a short cron secret without printing it": `CRON_SECRET: 'kurz'` throws with `CRON_SECRET`, not `kurz`.
    - "reads the scheduler switch": `SCHEDULER: 'internal'` works; `'sometimes'` throws a message naming `SCHEDULER`.
  - `retention.test.ts`: "deletes job runs older than 90 days and keeps leases".
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the registry, the tables, the runner, the controller, the scheduler, the configuration, the crons and the compose values.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && vp check --deny-warnings && pnpm check:catalog`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): add scheduled jobs`

### Task 9: Notification settings in the web app

**Files:**
- Create: `apps/web/src/app/settings/notification-settings-api.ts`, `apps/web/src/app/settings/notification-settings.ts`, `notification-settings.html`
- Modify: `apps/web/src/app/settings/settings-page.ts`, `settings-page.html`
- Test: `apps/web/src/app/settings/notification-settings-api.spec.ts`, `notification-settings.stories.ts`

**Interfaces:**
- Consumes: `notificationSettingsResponseSchema`, `NotificationMode`, `API_PATHS` (Task 1); the routes of Task 4; `ApiResult` (1b Task 10; move it into a shared web module if 1b kept it in `people-api.ts`).
- Produces:
  - `NotificationSettingsApi` (root injectable):
    - `settings: HttpResourceRef<NotificationSettingsResponse | undefined>`
    - `save(mode: NotificationMode): Promise<ApiResult>`, which reloads `settings` on success
  - `NotificationSettingsComponent` (`wg-notification-settings`) sits on the settings page after `Schriftgröße`. The texts need no address:
    - A `wg-fieldset` with the legend `Benachrichtigungen per E-Mail` and three radios, each with a description:

| Mode | Label | Description |
|---|---|---|
| `immediate` | `Sofort` | `Eine E-Mail, sobald es etwas Neues gibt.` |
| `daily` | `Einmal täglich um 7 Uhr` | `Eine Zusammenfassung am Tag, nur wenn es etwas Neues gibt.` |
| `off` | `Aus` | `Keine Benachrichtigungen per E-Mail.` |

    - The hint `Gilt auf allen Geräten. Einladungen und neue Zugangslinks kommen immer per E-Mail.`
    - When `mailEnabled` is false, the info hint `Der E-Mail-Versand ist noch nicht eingerichtet. Bis dahin kommen keine Benachrichtigungen an.`
    - The radios are disabled until the settings are loaded.
    - A change saves at once.
      - Success: the status message `Gespeichert.` (`role="status"`).
      - Failure: the alert `Das hat nicht geklappt. Bitte noch einmal versuchen.`, and the radios show the stored mode again.

- [ ] **Step 1: Write the failing tests.**
  - `notification-settings-api.spec.ts`: "parses the settings"; "returns the error code of a refused save".
  - `notification-settings.stories.ts`, with a fake API:
    - "Daily": `Einmal täglich um 7 Uhr` is checked.
    - "SaveImmediate": a click on `Sofort` sends `immediate`, and `Gespeichert.` is visible.
    - "SaveFails": the alert is visible, and `Einmal täglich um 7 Uhr` is checked again.
    - "MailOff": the info hint is visible.
- [ ] **Step 2: Run the tests.** `pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run test:stories`. Expected: FAIL.
- [ ] **Step 3: Implement** the service and the component, and add the component to the settings page.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run test:stories && pnpm --filter @wegweiser/web run build && pnpm --filter @wegweiser/web run lint:templates && vp check --deny-warnings && pnpm cspell`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(web): add notification settings`

### Task 10: Rights history page and data deletion in the web app

**Files:**
- Create:
  - `apps/web/src/app/people/audit-api.ts`, `apps/web/src/app/people/audit-texts.ts`
  - `apps/web/src/app/people/people-history-page.ts`, `people-history-page.html`
  - `apps/web/src/app/people/anonymize-dialog.ts`, `anonymize-dialog.html`
- Modify: `apps/web/src/app/people/people-api.ts`, `people-page.ts`, `people-page.html`, `apps/web/src/app/app.routes.ts`
- Test: `audit-texts.spec.ts`, `audit-api.spec.ts`, `people-history-page.stories.ts`, `anonymize-dialog.stories.ts`, `people-page.stories.ts` (extended), all in `apps/web/src/app/people/`

**Interfaces:**
- Consumes: `auditListResponseSchema`, `AuditEntry`, `anonymizeRequestSchema`, `API_PATHS` (Task 1); `ROLE_LABELS`, `ROLES`, `PeopleApi`, `permissionGuard` (1b); the routes of Tasks 3 and 7.
- Produces:
  - `AuditApi` (root injectable):
    - `entries: Signal<AuditEntry[]>`, `hasMore: Signal<boolean>`
    - `load(): Promise<ApiResult>` (first page), `loadMore(): Promise<ApiResult>` (with `before`)
  - `auditActionText(entry: AuditEntry): string` and `auditActorText(entry: AuditEntry): string` in `audit-texts.ts`:

| Action | Text |
|---|---|
| `user.invited` | `Eingeladen als {roles}` |
| `user.roles_changed` | `Rollen geändert von {before} auf {after}` |
| `user.access_reset` | `Zugang zurückgesetzt` |
| `user.deactivated` | `Deaktiviert` |
| `user.reactivated` | `Wieder aktiviert` |
| `user.anonymized` | `Persönliche Daten gelöscht` |

    - The texts of this table are the German values of the keys `audit.action.<action>` (ICU arguments `{roles}`, `{before}`, `{after}`); both functions take the translator as a second parameter (`auditActionText(entry: AuditEntry, t: Translator): string`).
    - Role lists use the `roles.*` names of the person's language in `ROLES` order, joined with `, `; an empty list is the key `audit.noRole` (`keine Rolle`).
    - The actor is its name, the key `audit.automatic` (`WEGweiser (automatisch)`) when `actor` is null, and `audit.deletedPerson` (`Gelöschte Person`) when its `name` is null. The subject of the entry follows the same rule.
    - `auditReasonText(reason: string | null, t: Translator): string`: the code `retention.deactivated_3_years` gives the key `audit.reason.deactivated3Years` (`Automatisch nach 3 Jahren Deaktivierung`); any other reason is shown as stored; `null` is `–`.
  - `PeopleHistoryPage`:
    - It has the route `personen/verlauf`, inside the shell, with `permissionGuard('users.manage')`, and the title `Verlauf der Rechte – WEGweiser`.
    - It shows the `h1` `Verlauf der Rechte` and the lead `Einladungen, Rollen, zurückgesetzte Zugänge und Deaktivierungen. Einträge lassen sich nicht ändern oder löschen.`
    - A `wg` table has the columns `Zeitpunkt` (`dd.MM.yyyy, HH:mm` in Berlin), `Wer`, `Was`, `Betrifft` and `Begründung` (`–` when empty).
    - The button `Ältere Einträge laden` appears while more exist. The empty state is `Noch keine Einträge.`
  - `PeoplePage` gains these:
    - The link `Verlauf der Rechte` next to `Person einladen`.
    - For deactivated people only, the row action `Persönliche Daten löschen`, which opens `AnonymizeDialogComponent`.
    - The error text for `not_deactivated`: `Nur deaktivierte Personen können gelöscht werden.`
  - `PeopleApi` gains `anonymize(id: string, reason: string): Promise<ApiResult>`.
  - `AnonymizeDialogComponent` takes the input `name` and has the output `confirmed` (the trimmed reason):
    - The heading `Persönliche Daten von {name} löschen`.
    - The text `Name, E-Mail-Adresse und alle Anmeldedaten werden gelöscht. Im Verlauf steht danach „Gelöschte Person“. Das lässt sich nicht rückgängig machen.`
    - The field `Grund`, required, with the hint `Zum Beispiel „Löschantrag vom 03.02.2027“. Bitte keine Namen eintragen.` and the message `Bitte einen Grund eingeben.` when it is shorter than 3 characters after trimming.
    - The buttons `Endgültig löschen` (danger style) and `Abbrechen`.

- [ ] **Step 1: Write the failing tests.**
  - `audit-texts.spec.ts`:
    - one case per action, with the exact texts above
    - `{ before: ['property_management'], after: ['board', 'admin'] }` gives `Rollen geändert von Hausverwaltung auf Beirat, Admin`
    - an empty `before` gives `keine Rolle`
    - a null actor gives `WEGweiser (automatisch)`, an actor with `name: null` gives `Gelöschte Person`
    - the same cases with the English translator give `Roles changed from Property management to Advisory board, Admin`, `no role`, `WEGweiser (automatic)` and `Deleted person`
    - `auditReasonText('retention.deactivated_3_years', t)` gives `Automatisch nach 3 Jahren Deaktivierung`, `auditReasonText('Löschantrag vom 03.02.2027', t)` gives the text as stored
  - `audit-api.spec.ts`: "parses a page"; "loads more with before": the second request carries `?before=<nextBefore>` and appends the entries.
  - `people-history-page.stories.ts`:
    - "Entries": three entries (an invitation by Erika Beispiel, an automatic anonymization, a role change of a person whose `name` is null, shown as `Gelöschte Person`), shown with their texts and Berlin times.
    - "Empty": `Noch keine Einträge.`
    - "LoadMore": the button loads a second page.
  - `anonymize-dialog.stories.ts`:
    - "RequiresReason": submitting empty shows `Bitte einen Grund eingeben.`
    - "Submits": `  Löschantrag vom 03.02.2027 ` emits `Löschantrag vom 03.02.2027`.
  - `people-page.stories.ts`:
    - "DeletionOnlyForDeactivated": `Persönliche Daten löschen` appears only in Paula Probe's row (`deactivated`).
    - "HistoryLink": the link `Verlauf der Rechte` points to `/personen/verlauf`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the services, the texts, the page, the dialog, the route and the people page changes.
- [ ] **Step 4: Run the checks.** As in Task 9. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(web): add rights history and data deletion`

### Task 11: End-to-end flows

**Files:**
- Create: `e2e/tests/history.spec.ts`, `e2e/tests/notification-settings.spec.ts`, `e2e/tests/jobs.spec.ts`
- Modify: `e2e/tests/a11y.spec.ts`

**Interfaces:**
- Consumes: the whole app on the Docker stack, which now runs as `wegweiser_app` with `SCHEDULER=internal`; the admin storage state and the helpers of 1b Task 12.
- Produces:
  - `E2E_CRON_SECRET`, read from the environment, with the compose value as the default.
  - Tests tagged `@smoke` stay safe against production: they change nothing.

- [ ] **Step 1: Write the failing tests.**
  - `jobs.spec.ts`:
    - "the job endpoint refuses calls without the secret" (`@smoke`): `request.get('/api/jobs/retention')` gives 401 `{ error: 'unauthenticated' }`.
    - "the local stack runs a job with the secret": with `Authorization: Bearer <E2E_CRON_SECRET>`, the answer is 200 with `status: 'succeeded'`.
  - `history.spec.ts`:
    - "a role change shows in the history":
      1. The admin invites Max Muster as `Hausverwaltung`.
      2. The admin changes his roles to `Beirat`.
      3. `Verlauf der Rechte` shows `Rollen geändert von Hausverwaltung auf Beirat`, with `Erika Beispiel` under `Wer` and `Max Muster` under `Betrifft`.
    - "deleting a deactivated person's data":
      1. The admin invites and deactivates Paula Probe.
      2. `Persönliche Daten löschen` with the reason `Löschantrag vom 03.02.2027`.
      3. Paula is gone from the list.
      4. The history shows `Persönliche Daten gelöscht`, and her earlier entries name `Gelöschte Person`.
  - `notification-settings.spec.ts`, "the e-mail setting is kept":
    1. On `/einstellungen`, choose `Sofort`, and `Gespeichert.` is visible.
    2. After a reload, `Sofort` is checked.
    3. The hint about the missing mail service is visible, because the stack has no Scaleway keys.
  - `a11y.spec.ts` adds `/personen/verlauf` in light and dark.
- [ ] **Step 2: Run the tests.** `docker compose down -v && pnpm --filter @wegweiser/shared build && pnpm --filter @wegweiser/e2e run test:e2e`. Expected: FAIL only where behavior is missing. Fix the app, never weaken a test. Then everything passes.
- [ ] **Step 3: Lint.** `vp check --deny-warnings`. Expected: PASS.
- [ ] **Step 4: Commit.** `test(e2e): add history, settings and job flows`

### Task 12: Docs, changeset and release

**Files:**
- Create: `.changeset/history-notifications-scheduling.md`
- Modify:
  - `README.md`, `.github/CONTRIBUTING.md`
  - `docs/agents/security.md`, `docs/agents/testing.md`, `docs/agents/tooling.md`
  - `docs/superpowers/specs/2026-12-01-wegweiser-design.md` (§5 "Zeitsteuerung" and "E-Mail-Versand": decided on 2026-12-16)
  - `.cspell.json`, `.codebook.toml` (through `pnpm cspell:sync`)

**Interfaces:**
- Consumes: everything above; the prerequisites from Alex.
- Produces:
  - `docs/agents/security.md` gains:
    - the append-only rule: only `appendAudit`, no change paths, new ledgers through `wegweiser_make_append_only`, corrections as new entries
    - the two roles and their variables, with no fallback and no `SET` in production code
    - `/api/jobs/*` only with `CRON_SECRET`
    - mail logs without addresses or content
    - amounts in history and notifications only with `amounts.read`
  - `docs/agents/testing.md` gains:
    - API tests run as `wegweiser_app`, and `asOwner` exists for owner-only setup
    - time-dependent code is tested with an injected `CLOCK`
    - the test mail senders
  - `docs/agents/tooling.md` gains the `croner` pin and the rule that a new job must fit the wake-up limit.
  - `README.md` gains these:
    - The table "Database roles and connections" from this plan.
    - The local stack after 1c: run `docker compose down -v` once, so the init script creates the role's login.
    - Jobs:
      - Vercel Cron and the three schedules
      - `SCHEDULER=internal` in Docker
      - a manual call with `curl -H "Authorization: Bearer $CRON_SECRET" localhost:8080/api/jobs/retention`
    - Mail: the three Scaleway variables, and `mail:test`.
    - Retention: the table from Task 7, with a pointer to #50.
    - 1b's first-admin command, which now needs `APP_DATABASE_URL`, the direct connection string of `wegweiser_app`, instead of `DATABASE_URL`.
  - A changeset (`minor` for `@wegweiser/api` and `@wegweiser/web`): "Add audit history, e-mail notifications, scheduled jobs and retention".

- [ ] **Step 1: Write the docs** above, then run `pnpm cspell:sync` and `pnpm cspell`.
- [ ] **Step 2: Run the full suite.** `pnpm run ci`. Expected: PASS end to end.
- [ ] **Step 3: Commit, push and open the pull request.**
  - Commit `docs: document history, notifications and jobs`.
  - Push `feat/11-stage-1c-history-notifications`.
  - Open the pull request with `Part of #11` in its body, not `Closes #11`: #48 can finish after the merge, and the epic closes with its last sub-issue.
  - Expected: all CI jobs green.
- [ ] **Step 4: Merge only after #81 and #82.** Ask Alex whether both are done, then merge. Expected after the merge:
  - `deploy` runs green, including the `@smoke` tests.
  - The Vercel project lists the three cron jobs under Settings → Cron Jobs.
  - Alex starts `retention` once with the dashboard's "Run" button, and the function log shows 200.
  - If the dashboard lists no cron jobs after `deploy --prebuilt`, **stop and ask Alex**. It was never checked whether Vercel takes crons from a prebuilt deploy of a project that is not connected to Git.
- [ ] **Step 5: Mail check (#48), once the Scaleway keys are set.**
  - Alex runs locally, with the direct connection string of `wegweiser_app` and the Scaleway values from the password manager. `AUTH_SECRET` is a throwaway value, as in 1b Task 14 Step 6:

    ```bash
    APP_DATABASE_URL='<direct URL of wegweiser_app>' APP_ORIGIN=https://beirat.weg-ths.de AUTH_SECRET="$(openssl rand -base64 32)" MAIL_FROM=noreply@mail.weg-ths.de SCALEWAY_PROJECT_ID='<id>' SCALEWAY_SECRET_KEY='<key>' pnpm --filter @wegweiser/api run mail:test -- --to '<own address>'
    ```

    Before that, run `pnpm --filter @wegweiser/api build`.
  - The mail arrives, and its headers show SPF, DKIM and DMARC as `pass`.
  - Then Alex sets his own setting to `Sofort`, has an admin change one of his roles, and gets the mail.

## Out of scope for 1c

- Push notifications, an in-app notification list and replies by mail (spec §8).
- Notification settings per area: the `category` column is ready for them.
- Bounce webhooks (Scaleway Topics and Events): Scaleway blocks undeliverable addresses itself.
- A hash chain over the history.
- Document retention classes and the deletion hold (#50): stage 2, as further rules of the `retention` job.
- Reminder rules: stage 2 on, through `notify` with `dueAt`.
- The simple history of normal tasks: stage 2.
- History entries for costs, resolutions, approvals and the reserve: stages 4 to 6, each through `appendAudit` and `wegweiser_make_append_only`.
- Per-project rights entries: stage 2, through the same `appendAudit`.
