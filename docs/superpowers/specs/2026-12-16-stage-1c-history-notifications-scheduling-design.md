# Stage 1c: History, Notifications and Scheduling – Design

Status: 2026-12-16. Written in a brainstorming with Alex for the stage 1c epic (#11). Points marked **(Alex)** are Alex's decisions; everything else is the builder's call and can be corrected when Alex reviews this document. The main design is `2026-12-01-wegweiser-design.md` (the spec); this document details its stage 1 points "Verlauf", "Benachrichtigungen", the scheduling in section 5 and section 12 items 3 and 9. It builds on plan 1b (`docs/superpowers/plans/2026-12-16-stage-1b-sign-in-and-roles.md`): its section "User, role and rights model", the mail port of its Task 4 and the people administration of its Task 6.

## 1. Intent

Stage 1c lays the ground that every later stage plugs into: an audit history nobody can change, e-mail notifications that respect each person's choice, and scheduled jobs that run the same way on Vercel and in the Docker image. Later stages only add their entries, notification kinds, reminder sources and retention rules.

In 1c itself few things produce content: costs, resolutions, approvals and the reserve arrive in stages 4 to 6, tasks with deadlines and attachments with retention periods in stage 2. The first real producer is the rights model of stage 1b. 1c wires it in so the ground is proven by real use, not only by tests.

## 2. Goals, non-goals, anti-goals

**Goals**
- Audit history for costs, resolutions, approvals, rights and reserve corrections: append-only, correction only by a new entry, enforced by the database and the application (spec §6, §12.3).
- E-mail notifications per person: immediate, daily digest or off (spec §6), on a base that push can reuse later.
- Scheduled jobs through Vercel Cron Jobs, and through an in-process scheduler in the Docker image, behind one job registry (spec §5).
- The EU mail provider behind plan 1b's mail-sending interface.
- Retention and anonymization for the data that exists in stage 1.

**Non-goals (1c)**
- Push notifications, an in-app notification list, replies by mail (spec §8).
- Notification settings per area (see §4, decision 1).
- Retention classes for documents and the deletion hold: they arrive with attachments in stage 2 (values proposed on #50).
- Reminder rules: the first ones come with task deadlines in stage 2.

**Anti-goals** (from spec §3)
- Too many mails annoy people.
- Amounts or rights data reach people without the right to see them, through the history or a mail.
- Costs grow beyond the budget.

## 3. Constraints

- Stack and portability as in AGENTS.md and plan 1a: NestJS API, Drizzle on Postgres (Neon, PGlite in tests), only `apps/api/src/db/` touches the database, no `@vercel/*` package or `VERCEL_*` variable under `apps/api/src/`, configuration only through `readConfig`.
- Amounts are readable only with the app permission `amounts.read` (Beirat and HV, also not for an Admin without one of these roles), inside history entries and mails too.
- The rules of plan 1b apply: deny by default, rights checks only through the functions of `packages/shared` (`resolveAccessLevel`, `hasLevel`, `hasAppPermission`), the address from `formOfAddress(roles)`, no tokens, secrets or links in logs.
- Deadlines and times are concrete dates. Times are stored in UTC and shown in Europe/Berlin.
- User-facing text is German; Beirat is addressed with "du", HV, owners and guests with "Sie" (plan 1b provides the role-dependent address).
- The repository is public: no secrets, example data only.

## 4. Decisions by Alex (2026-12-16)

1. **Notification settings: one setting per person (Alex)** for everything: immediate, daily or off. The data model keeps a category column so settings per area can come later without a rebuild. Invitations and access mails are not notifications and are always sent.
2. **Mail provider: Scaleway Transactional Email (Alex)**, Essential plan, region `fr-par`, sender `WEGweiser <noreply@mail.weg-ths.de>` on the subdomain `mail.weg-ths.de` (#48).
3. **Retention: the model and the proposed values on #50 (Alex)** are the starting point; Alex confirms the values before production.
4. **Append-only enforcement: application, database trigger and a separate database role for the running app (Alex).**
5. **Immediate mails go out right after saving (Alex)**, not from a job every few minutes. Such a job would keep Neon's free database awake around the clock (see §5, Sending).

## 5. Approaches

**Append-only history**
- A: the code only appends, and a Postgres trigger rejects UPDATE, DELETE and TRUNCATE. Protects against bugs, but the app owns the tables and could disable the trigger.
- **B (chosen by Alex):** A plus a runtime role without UPDATE, DELETE or TRUNCATE on append-only tables; only migrations run as the owner. Costs one owner step (role password, connection string).
- C: B plus a hash chain that makes edits by a database admin detectable. Too much for this size.

**Scheduling**
- **A (chosen):** one job registry in code. Vercel Cron calls `/api/jobs/<name>`; in the Docker image an in-process scheduler calls the same handlers on the same schedule. A test keeps `vercel.json` and the registry in step.
- B: like A, but a separate cron container calls the endpoints over HTTP in the Docker setup. One more container for no gain.

**Sending**
- A: an outbox in the database, emptied by a job every 5 minutes, which bundles all waiting changes per person. First chosen, then dropped: Neon's Free plan includes 100 CU-hours per project and month and suspends a database after 5 minutes without queries (neon.com/pricing, checked 2026-12-16). A query every 5 minutes keeps the database awake around the clock, about 180 CU-hours a month. The allowance would run out after about 16 days, and Neon would then stop the database, and with it the whole app, until the month ends. Paying for it (Launch, USD 0.106 per CU-hour) would cost about USD 19 a month and break the budget.
- **B (chosen by Alex):** the same outbox, but the request that saved a change sends the immediate mails right after its transaction, while the database is awake anyway. The outbox stays the record and the source for retries and for the digest. Costs: saving takes about half a second longer, and several changes in quick succession give several mails instead of one.
- C: empty the outbox only every 30 minutes. Within budget, but "immediately" would mean "within half an hour".

Alex did not object to the choice for scheduling.

## 6. Design

### 6.1 Audit history

- **One table `audit_entries`** for all areas:
  - `id` (bigint identity, gives the order), `occurred_at` (timestamptz, set by the database)
  - `actor_id` (`uuid` reference to `users.id`; null means the system, for example a job or the first-admin command)
  - `action` (a code such as `user.roles_changed`, from a list in code)
  - `subject_type`, `subject_id` (what the entry is about), `project_id` (optional, for rights checks later)
  - `data` (jsonb, validated per action with a Zod schema; persons appear only as user ids, never as names or e-mail addresses)
  - `reason` (text, optional), `corrects_id` (reference to the entry it corrects; a correction requires a reason)
- **Writing:** only through `append(tx, entry)` inside the same transaction as the change it records, so there is no change without its entry. There is no update or delete function.
- **Enforcement in the database:**
  - A trigger function raises an error on UPDATE and DELETE (row triggers) and TRUNCATE (statement trigger).
  - The running app connects as its own role (working name `wegweiser_app`). It has SELECT and INSERT on append-only tables and the usual rights on all others (default privileges). Migrations run as the owner, as plan 1a already does in the deploy workflow.
  - The owner creates the role with login and a password before the first deploy of 1c (#81); the password is never in the repository. The migration creates the role without login only if it is missing (fresh databases, tests) and grants the rights.
  - At start, the app refuses to run when its role can change an append-only table, so a wrong connection string cannot remove this layer unnoticed.
  - A SQL helper makes any table append-only (triggers plus revoked rights), so stages 4 to 6 use one line per ledger table.
- **Enforcement in the application:** the history module is the only code that touches the table, and a test fails if code under `apps/api/src` updates or deletes it.
- **Persons and GDPR:** entries refer to the account. When a person is anonymized, only the account changes ("Gelöschte Person"); the history stays untouched. Free text such as a reason can still contain a name; the UI asks for factual reasons.
- **Reading:** the history of an item is visible to whoever may see the item; amount fields declared per action are removed unless the reader has `amounts.read`. The history of people and roles needs `users.manage`.
- **In 1c:** every changing method of plan 1b's `UsersService` writes its entry in its own transaction: `invite`, `inviteFirstAdmin` (actor null), `setRoles` (old and new roles), `resetAccess`, `deactivate`, `reactivate`, plus 1c's own anonymization. Sign-ins, passkeys and sessions stay out of scope, as in plan 1b. Per-project rights arrive in stage 2 and attach to the same `append`. Admins get a page "Verlauf der Rechte" next to the people administration (`/personen`) with time, who, what, whom it concerns and the reason; the system appears as "WEGweiser (automatisch)", an anonymized person as "Gelöschte Person".

### 6.2 Notifications

- **Settings:** one row per person, channel and category (`*` in 1c) with the mode `immediate`, `daily` or `off`. Without a row the mode is `daily`, so nobody is flooded on day one. The settings page gets a fieldset "Benachrichtigungen per E-Mail" with "Sofort", "Einmal täglich um 7 Uhr" and "Aus". The setting is stored on the server (unlike theme and text size, which are per device).
- **Producing:** `notify(tx, { recipients, kind, subject, data, dueAt? })` inside the transaction of the change. It skips the person who acted and deactivated accounts, and creates one notification plus one pending e-mail delivery per recipient. `dueAt` (default now) is the hook for reminders in later stages.
- **Outbox:** notifications and their deliveries per channel are separate rows, so push later adds a channel instead of a new system. The mode is read at sending time, so a changed setting also applies to waiting notifications.
- **Immediate:** after the transaction of the change has committed, the same request sends the new deliveries of recipients in `immediate` mode: one mail per person and request, the recipients in parallel, with a time limit of a few seconds in total. Whatever fails or runs out of time stays pending for the retry job; the change itself is never rolled back because of a mail. Deliveries of people in `off` mode are marked skipped. The hook runs in the services after their transaction (in 1c: `UsersService`); the plan names it.
- **Retry:** a job every 2 hours sends due pending deliveries of people in `immediate` mode, including reminders whose `dueAt` has passed.
- **Daily:** the digest job runs at 05:00 and 06:00 UTC, because Vercel Cron runs in UTC. It sends only once it is at least 7:00 in Europe/Berlin (06:00 UTC in winter, 05:00 UTC in summer, when the 06:00 run catches a missed or failed one). A claim per person and day keeps it to one digest a day. Each person in `daily` mode with pending deliveries gets one mail per day; an empty digest is not sent.
- **Kinds:** each notification kind has its German subject and text for both forms of address (`formOfAddress` of the recipient's roles), and a link into the app built from `APP_ORIGIN` (plan 1b). Mails are plain text, like plan 1b's access mails, without tracking, with a footer that links to `/einstellungen`.
- **In 1c:** a person whose roles change gets a notification (kind `roles.changed`). Later stages add their kinds.
- **Failures:** a failed delivery is retried by the next run; after 5 attempts it is marked failed and logged without mail content or addresses. Delivery is at least once: if a mail went out but marking it sent failed, a retry can send it a second time. That is rare and accepted.

### 6.3 Mail delivery

- Plan 1b defines the mail port: `MailSender` with `enabled` and `send(mail: OutgoingMail)`, the token `MAIL_SENDER`, and `OutgoingMail = { to, subject, text, kind }` with `kind` `invitation` or `reset`. 1c adds the kinds `notification` and `digest`.
- 1c adds `ScalewayMailSender`: a small REST client with `fetch` and no SDK, configured with the Scaleway secret key, project id and the sender address; the region is fixed to `fr-par`. Scaleway's API takes `html` next to `text` (both SDKs, checked 2026-12-16), so the client sends an escaped HTML twin of the plain text; subjects have at least 10 characters, Scaleway's minimum. `MailModule` binds it to `MAIL_SENDER` when its configuration is complete; otherwise `DisabledMailSender` stays bound, so development and tests run without a key.
- Invitations and access mails keep going directly through `UsersService`, outside the notification settings and the outbox. Once Scaleway is bound, they go out by mail as well (`mailSent: true`), and the admin page still shows the link.
- Bounces: Scaleway blocks undeliverable addresses itself. Bounce webhooks (Scaleway Topics and Events) are not part of 1c.
- Tests use a fake sender; one test checks the request the Scaleway client builds against a stubbed `fetch`.

### 6.4 Scheduling and jobs

- **Registry:** `JOBS` lists each job with name, cron schedule (UTC) and handler. Jobs in 1c:
  - `notifications-retry`: every 2 hours
  - `notifications-digest`: at 05:00 and 06:00 UTC
  - `retention`: once a night at 02:00 UTC, together with a retry run, so it adds no extra wake-up
- **Database budget:** every run wakes the Neon database for about 5 minutes (its scale-to-zero delay on the Free plan). The schedule above wakes it about 13 times a day, roughly 8 CU-hours a month of the 100 included, before real use. A job runs at most once an hour, and a test on the registry enforces it.
- **Vercel:** `apps/api/vercel.json` gets one `crons` entry per job with the path `/api/jobs/<name>`. A test checks that the entries equal the registry. Vercel calls with GET and `Authorization: Bearer <CRON_SECRET>`; the endpoint compares in constant time, answers 401 without the right secret, 404 for an unknown job, and is disabled when no secret is configured.
- **Docker:** with `SCHEDULER=internal` the app starts an in-process scheduler (`croner`, UTC) that calls the same handlers. It is off by default and switched on in `compose.yaml`. The image uses two connection strings as well: the owner's for the migrations it runs before start, the runtime role's for the app.
- **Runner:** every run goes through one runner that records it (`job_runs`: job, start, end, status, counts) and prevents overlapping runs of the same job with a lease that is taken atomically in the database. Session advisory locks are not used, because Neon's pooler does not support them.
- **Idempotent jobs:** Vercel delivers on a best-effort basis (a run can be missed or doubled, failed runs are not retried). Every job works from the state in the database (pending deliveries, digest per person and day, expired rows), so a doubled run does nothing and a missed run is caught up by the next one.
- **Limits:** each run handles a bounded batch so it stays well below the function time limit (300 s by default on Pro).
- Vercel now calls Cron Jobs "legacy" and plans "Schedules" as their successor. With the registry, a switch only changes `vercel.json`.

### 6.5 Retention and anonymization

- **Rules:** the `retention` job runs a list of rules, each in its own transaction, and records the counts in its run. Rules in 1c:
  - sent, skipped or failed notifications: deleted 90 days after creation
  - job runs: deleted after 90 days
  - invitation links of plan 1b: deleted 30 days after expiry, use or revocation
  - digest claims (one per person and day): deleted after 90 days (builder's call)
  - expired sessions and verifications of Better Auth: deleted one day after expiry (builder's call, data minimization)
  - accounts deactivated more than 3 years ago: anonymized (#50)
- **Anonymization** (only for deactivated people; people are never deleted, plan 1b): replaces `users.name` with "Gelöschte Person" and `users.email` with a unique placeholder that cannot receive mail, clears `image`, removes the sign-in data (`accounts`, `passkeys`, `two_factors`, `sessions`), the roles, the invitations, the notification settings and waiting deliveries, keeps the id, and writes a history entry. An admin can also anonymize a deactivated person at once (GDPR request) on the people page.
- **Documents:** the retention classes, the start rule and the deletion hold from #50 arrive in stage 2 as further rules of the same job.

### 6.6 Configuration and owner steps

- New configuration, read through `readConfig`: `APP_DATABASE_URL` (the runtime role), `CRON_SECRET`, `SCALEWAY_SECRET_KEY`, `SCALEWAY_PROJECT_ID`, `MAIL_FROM` and `SCHEDULER`. Links in mails use `APP_ORIGIN` from plan 1b.
- The Neon integration on Vercel sets `DATABASE_URL` for the owner, and its variables can probably not be overwritten. So the app reads its own variable, `APP_DATABASE_URL`, with no fallback to `DATABASE_URL`; migrations keep reading `DATABASE_URL` (builder's call, settled in the plan).
- Owner steps:
  - #48: Scaleway account, domain, DNS at INWX, API key in Vercel.
  - #81: create the runtime role with login and a password and store its connection string as `APP_DATABASE_URL` in Vercel, before the first deploy of 1c.
  - #82: set `CRON_SECRET` in Vercel.

## 7. Left to the builder (the plan)

Exact table and column names, the Scaleway API path and request shape (checked at plan time), batch sizes, the lease mechanism, and the wording of mails and pages within the tone rules of the design system.

## 8. Out of scope

Push and an in-app notification list (later extension), notification settings per area, replies by mail, bounce webhooks, a hash chain, document retention and the deletion hold (stage 2), reminder rules (stage 2 onwards), the simple history of normal tasks (stage 2), and history producers for costs, resolutions, approvals and the reserve (stages 4 to 6).

## 9. Language (added 2026-12-17)

Alex made the app multilingual (`2026-12-17-multilingual-design.md`). For this stage it means:

- A mail is written in the recipient's language (`users.locale`), next to the address (du or Sie). Digests are built per person, so no grouping by language is needed.
- Every text of mails, settings and the history page is a message key with a German source text; dates follow the language (`formatBerlinDate(date, locale)`).
- The history stores codes and values, not translated text. An anonymized person is stored with a technical marker, and the API answers `name: null`; the web app shows the words "deleted person" in the reader's language. The automatic reason of the retention job is a code (`retention.deactivated_3_years`); a reason an admin types is written content and stays as typed.
