# Stage 2d-1: Maintenance Entries and Log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The board keeps one permanent entry per maintenance, inspection or own check, sees what needs someone, and logs every execution with result, report, files and outage.

**Architecture:** An entry has a fixed rhythm (start date plus interval) and at most one open date; closed dates are its log. Rhythm and status are pure functions in `packages/shared`, used by API and web app alike. One revision per entry guards every change. Files get their own table, but the upload protocol and the web parts are shared with the tasks.

**Tech Stack:** NestJS, Drizzle/Postgres, zod/mini in `packages/shared`, Angular (signals, zoneless), Vitest, Storybook, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-02-stage-2d-maintenance-design.md`, sections 4, 5, 7, 10 and 11.

## Global Constraints

- Every route needs the new app permission `maintenance.manage`, held by `board` only. An admin or the HV without the role Beirat gets 403.
- Kinds: maintenance, inspection, own check. Carried out by: a provider, HV, house staff, lift attendants, board. Interval: every n weeks, months or years, or once.
- "Every week" (n = 1, weeks) is refused until 2d-2; two weeks and more work.
- Dates are concrete calendar days (`yyyy-MM-dd`, Berlin). There is only ever one open date per entry.
- "Done according to the HV" and "Report seen" are two states with their own icon and word. Without an expected report the state is "Done".
- Dropping needs a reason. A moved due date keeps the original one, which is the one that counts.
- Report preset: yes for maintenance and inspection, no for own checks. Days to announce an outage: preset 7.
- Retention: files and names of participants go ten years after the execution; dates, results and notes stay.
- File types, 25 MB, storage and download rules as in 2b. Names of entries, participants, files and notes appear in no log line, URL or error.
- **Not in this plan:** weekly checks, reminders, the start page card (2d-2); evaluation, tasks from defects, comments, entries on the provider's page (2d-3).
- Every route is tested with no session, wrong role, foreign `Origin` (writes) and invalid input.
- German is the source language ("du"); every component has a story; examples use invented data only.
- The initial bundle stays under the 600 kB warning: all pages load lazily.

## Review Focus

- **Files of the maintenance must survive the nightly cleanup.** `removeOrphanedFiles` deletes every stored file that no row names; it must know the new table too.
- Rhythm at the end of a month: 31 January monthly gives 28 or 29 February and then 31 March; 29 February yearly gives 28 February and, in a leap year, the 29th again.
- Two board members record the same execution at the same time: the second is told, and no second next date appears.
- Someone marks the wrong entry as done: it can be taken back, with the next date and the "not done" dates it created.
- An outage is announced and then moves: the tick goes and the page says so, also when only the appointment moves.

---

### Task 1: Permission, contracts, rhythm and status in `packages/shared`

**Files:** Create `packages/shared/src/{maintenance.ts,maintenance-rhythm.ts,maintenance-status.ts}`; Modify `access.ts`, `api.ts`, `index.ts`; Test `packages/shared/test/{maintenance,maintenance-rhythm,maintenance-status,access}.test.ts`.

**Interfaces (Produces):**

```ts
// access.ts: 'maintenance.manage' → ['board']
// api.ts: API_PATHS.maintenance = '/api/maintenance'; API_ERROR_CODES gains 'maintenance_changed', 'maintenance_logged', 'maintenance_date_closed', 'maintenance_not_reversible'
const MAINTENANCE_KINDS = ['maintenance', 'inspection', 'own_check'] as const;
const MAINTENANCE_PERFORMERS = ['provider', 'property_management', 'house_staff', 'lift_attendants', 'board'] as const;
type MaintenanceInterval = { unit: 'once' } | { unit: 'week' | 'month' | 'year'; count: number }; // 1–60; week ≥ 2
const maintenanceInputSchema; // { name ≤ 200; place ≤ 100; kind; performer; providerId: uuid | null; interval;
  // responsibleIds: uuid[]; reportExpected; announceDays: 0–90 | null (null: no outage expected); note: RichText | null }
  // providerId is set exactly when performer is 'provider'
const createMaintenanceSchema; // input plus due: iso date
const updateMaintenanceSchema; // input plus revision
// A day, or a day with a time.
type Moment = { date: string; time: string | null }; // time 'HH:MM'
type Outage = { from: Moment; until: Moment | null; text: string }; // until not before from; text ≤ 500
const executionSchema; // { doneOn; result: 'no_findings' | 'defect'; note ≤ 2000 | null; participants ≤ 500 | null; reportSeen: boolean }
type DateState = 'open' | 'done' | 'dropped' | 'not_done';
const maintenanceDateSchema; // { id; state; due; originalDue; appointment: Moment | null; outage: Outage | null; announcedOn;
  // doneOn; result; note; participants; reportSeenAt; dropReason; files: Attachment[] }

// maintenance-rhythm.ts. Counted from the start each time, never from the previous date.
function rhythmDate(start: string, interval: MaintenanceInterval, n: number): string;
/** The first date after `after`, and those between `due` and it that were passed over. */
function continueRhythm(input: { start: string; interval: MaintenanceInterval; due: string; closedOn: string }): { next: string | null; skipped: string[] };

// maintenance-status.ts
type Attention = 'overdue' | 'announce' | 'appointment_missing' | 'report_missing';
function announceBy(date: { appointment; outage }, announceDays: number | null): string | null;
function attentionOf(entry, dates, today: string): { kind: Attention; dateId: string; on: string }[];
```

- `once` continues with `next: null`. `continueRhythm` looks for the first date after both `due` and `closedOn`.
- Attention: `overdue` when open and due before today; `announce` from 14 days before the last day to announce until it is announced or the outage has begun; `appointment_missing` from 30 days before the due date without an appointment, for provider and HV, with intervals of three months or more and `once`; `report_missing` as soon as it is done, a report is expected and not seen.

- [ ] Write failing tests for the rhythm, with these values: quarterly from `2027-03-31`, done `2027-10-15` → next `2027-12-31`, skipped `['2027-06-30', '2027-09-30']`; yearly due `2027-03-01`, done `2027-02-15` → next `2028-03-01`, nothing skipped; done on the day of a later date → that date is skipped and the next one follows; the month ends of Review Focus; every two weeks across the clock change.
- [ ] Write failing tests for the status: each kind one day before, on and after its limit; `announceDays` 7 with an outage on `2027-04-14` → `2027-04-07`; without an outage the appointment counts; `null` never asks; an ended entry still asks for a missing report only.
- [ ] Write failing tests for the schemas: every week refused, every two weeks accepted; provider without id and id without provider refused; `until` before `from` refused; drop without reason refused; `appPermissionsOf(['admin'])` and `(['property_management'])` lack the permission.
- [ ] Run `pnpm exec vp test run packages/shared`; expect failures. Implement, run again, commit `feat(shared): add maintenance contracts`.

### Task 2: Tables and routes of the entries

**Files:** Create `apps/api/src/db/{maintenance-tables.ts,maintenance-repository.ts}`, `apps/api/src/maintenance/{maintenance.module.ts,maintenance.controller.ts,maintenance.service.ts}`, migration `0018`; Modify `schema.ts`, `app.module.ts`, `db/providers-repository.ts`; Test `apps/api/test/maintenance.test.ts`, `providers.test.ts`.

**Interfaces:** Consumes task 1. Produces:

- `maintenance_entries(id, name, place, kind, performer, provider_id → service_providers, interval_unit, interval_count null, rhythm_start date, report_expected, announce_days null, note_doc jsonb null, revision int default 1, created_by, created_at, ended_at null)` with checks for the enums, for provider and performer, and for `once` without a count.
- `maintenance_responsible(entry_id cascade, user_id, primary key both)`.
- `maintenance_dates(id, entry_id cascade, state, due, original_due, appointment_date, appointment_time, outage_from_date, outage_from_time, outage_until_date, outage_until_time, outage_text, announced_on, done_on, result, note, participants, report_seen_at, report_seen_by, drop_reason, created_by_date_id null, closed_at, closed_by)`; a unique index on `entry_id` where `state = 'open'`. `created_by_date_id` names the date whose closing created the row.
- `maintenance_events(id bigint identity, entry_id cascade, date_id null, actor_id, kind, data jsonb, occurred_at)`. Data holds changed field names, dates and ids, never notes, participants or file names.
- `GET /api/maintenance`: all entries, ended ones too, each with its open date and those closed dates that `attentionOf` or the last execution need. `GET /:id`: with all dates, newest first, and the history. `GET /api/maintenance/people`: active people with the role Beirat, id and name.
- `POST /` creates the entry with its first date, `rhythm_start = due`. `PUT /:id` changes the fields; a new interval sets `rhythm_start` to the open due date. `POST /:id/end`: an open date that is not due yet is removed; one that is overdue becomes `not_done`, with the dates skipped since. `POST /:id/resume { due, revision }`. `DELETE /:id` only without a closed date, else 409 `maintenance_logged`.
- Every write names the `revision`, locks the entry row, answers 409 `maintenance_changed` when it differs, and raises it. This holds for task 3 and 4 as well.
- A provider is chosen with `lockForChoice`; an archived one that the entry has already may stay. `isInUse` and `isStillNamed` of the providers cover maintenance entries too. The message of `provider_in_use` no longer speaks of tasks only.
- Responsible people must be active and have the role Beirat when chosen. Someone who loses the role later is left out of answers.

- [ ] Write failing tests: the matrix of Global Constraints per route, with admin and HV as wrong roles; round trip of every field; two updates with the same revision; ending before and after the due date; resuming; deleting with and without a log; a provider used only by an entry cannot be deleted, and the HV learns only that it is in use.
- [ ] Implement; `pnpm --filter @wegweiser/api exec drizzle-kit generate` (additive only).
- [ ] `pnpm exec vp test run apps/api`, commit `feat(api): add maintenance entries`.

### Task 3: Dates and log

**Files:** Create `apps/api/src/maintenance/{maintenance-dates.controller.ts,maintenance-dates.service.ts}`; Modify the repository and module; Test `apps/api/test/maintenance-dates.test.ts`.

**Interfaces (Produces),** below `/api/maintenance/dates/:id`, all with `revision` in the body:

| Route | Body | Effect |
|---|---|---|
| `PUT /due` | `due` | open only; `original_due` and the rhythm stay |
| `PUT /appointment` | `Moment \| null` | open only |
| `PUT /outage` | `Outage \| null` | open or done |
| `PUT /announced` | `on: date \| null` | needs an outage or an appointment |
| `POST /done` | execution, `next: date \| null` | closes; `next: null` only for `once` |
| `POST /drop` | `reason` ≤ 500, `next` | closes |
| `PUT /record` | execution | corrects a done date; the next date stays |
| `PUT /report` | `seen: boolean` | done only |
| `POST /reopen` | – | takes back the latest closing |

- A route that does not fit the state of the date answers 409 `maintenance_date_closed`.
- `POST /api/maintenance/:id/past`: execution plus optional `due` (default `doneOn`); adds a done date without touching the open one. `doneOn` and `closedOn` may not lie in the future (Berlin day from `CLOCK`).
- Closing runs `continueRhythm` with the original due date. The skipped dates become `not_done` rows, the next one an open row, both with `created_by_date_id`. When `next` differs from the suggestion, `rhythm_start` becomes `next`. `once` sets `ended_at`.
- Reopening is possible for the date that created the open one, or that ended a `once` entry: it deletes the rows it created and restores `rhythm_start`. It is refused with 409 `maintenance_not_reversible` when the open date already has an appointment, an outage or was moved. The previous `rhythm_start` is kept in the event's data.
- When the day of `outage.from`, or of the appointment without an outage, changes, `announced_on` becomes null; the answer carries `announcementReset: true`.

- [ ] Write failing tests: each row of the table in each state; the quarterly example of task 1 end to end; `next` changed by the person, and the date after that; done twice at once, where exactly one open date remains; reopening with skipped dates, and its refusal; a past execution older than the entry; the tick goes when the day moves and stays when only the time does; events without note, participants or reason.
- [ ] Implement, `pnpm exec vp test run apps/api`, commit `feat(api): log maintenance executions`.

### Task 4: Files and retention

**Files:** Create `apps/api/src/maintenance/{maintenance-files.controller.ts,maintenance-files.service.ts}`, `apps/api/src/db/{maintenance-files-repository.ts,maintenance-retention.ts}`, `apps/api/src/storage/upload-protocol.ts`, migration `0019`; Modify `tasks/attachments.service.ts`, `db/attachment-retention.ts`, `retention/{orphaned-files,retention-rules}.ts`, `docs/operations.md`; Move `tasks/{attachment-files,content-disposition}.ts` to `storage/`; Test `apps/api/test/{maintenance-files,retention,attachments}.test.ts`.

**Interfaces (Produces):**

- `maintenance_files`, columns as `task_attachments` with `date_id` cascade instead of `task_id`. Files belong to a done date only.
- `POST /dates/:id/files` → `UploadTicket`, `POST /files/:id/confirm`, `GET /files/:id/file`, `DELETE /files/:id`; rules, codes and answers as for attachments. Changing files does not need a `revision`: an upload takes time, and the entry may change meanwhile.
- `upload-protocol.ts`: what both services share (type check, key, ticket, size check after the upload). The tests of the attachments stay unchanged and green.
- `storedFileKeys(db): Promise<Set<string>>` with the keys of **both** tables replaces `attachmentKeys` in `removeOrphanedFiles`.
- Rules: `maintenanceFiles` (`done_on` more than 10 years ago: rows, then files), `maintenanceParticipants` (sets `participants` to null, same limit), and `abandonedUploads` covers both tables. The constant `MAINTENANCE_RETENTION_YEARS = 10` lives in `packages/shared/src/maintenance.ts`.
- Reopening or deleting an entry removes its files after the commit with `removeFiles`.

- [ ] Write the failing test for Review Focus first: a confirmed maintenance file, older than a day, is still in the storage after a retention run; also when there is no task file at all.
- [ ] Write failing tests: the matrix per route; a file on an open date refused; another person's upload; ten years minus and plus a day; participants gone, result and note still there; a late retention run does not touch younger files.
- [ ] Implement; add the rows to the table in `docs/operations.md`; `pnpm exec vp test run apps/api`, commit `feat(api): add files to maintenance executions`.

### Task 5: Share the file parts of the web app

**Files:** Create `apps/web/src/app/files/{file-owner.ts,file-list.ts,.html,.css,.stories.ts}`; Move `tasks/{attachment-uploads,attachments-api,file-size}.ts` with specs to `files/`; Modify `tasks/task-attachments.*` and its users.

**Interfaces (Produces):**

```ts
type FileOwner = { kind: 'task' | 'maintenance'; id: string };
// AttachmentsApi: announce(owner, file), confirm(owner, id), remove(owner, id), address(owner, id)
// AttachmentUploads: every method that took a taskId takes a FileOwner; what reloads after a change is chosen by its kind
// FileList: inputs owner, ownerName, files, refusal: ApiErrorCode | null, headingLevel; holds all of today's TaskAttachments except its access rules
```

- [ ] No visible change for tasks: move the files, keep specs and stories of the task attachments green with changed imports only, and run `e2e/tests/attachments.spec.ts`.
- [ ] Write failing specs: two owners with the same id but another kind do not see each other's uploads; the routes per kind.
- [ ] Implement, `pnpm --filter @wegweiser/web run test` and the stories, commit `refactor(web): share the file list`.

### Task 6: Overview page and entry form

**Files:** Create `apps/web/src/app/maintenance/{maintenance-api,maintenance-page,maintenance-dialog,maintenance-groups,interval-text,maintenance-status-chip}.*` with specs and stories, `testing/example-maintenance.ts`; Modify `app.routes.ts`, `shell/nav-items.ts`, `projects/projects-page.{ts,html}`, `ui/icon-names.ts`, the sprite, catalogs.

**Interfaces (Produces):** `MaintenanceApi` (root service, per account like `ProvidersApi`): `entries` resource, `entry(id)`, `people` resource, one method per route, each `Promise<ApiResult>`, reloading after success. `groupMaintenance(entries, filter, today)` → `{ toDo; ahead; byPlace }`.

- Route `wartung`, `permissionGuard('maintenance.manage')`, entry "Wartung" in the board group after the providers, `tabBar: false`; the projects page links to it on narrow screens, as to the providers. New icon `wrench` in the style of the set, added the way `docs/agents/ui.md` describes.
- Layout as in the spec, section 7, without the block for weekly checks: to do (sorted by the day it has to happen), the next 90 days, then all by place, each with next date, interval, who carries it out and the last execution. An entry with two reasons has two lines under "Zu tun". Filters by kind and by who carries it out, a switch for ended entries (off). A live region says how many match. Own texts for "none yet" and "none match".
- The form is one dialog for new and edit, built like `ProviderDialogComponent`: closing a changed form asks, errors at their field, `maintenance_changed` keeps the values and offers the other state. Place suggests those in use. Kind presets the report only while the person has not touched it. Without responsible people it says that the whole board counts. The interval offers "einmalig" and every n weeks, months or years; for one week it says that weekly checks follow.
- The page says in one sentence that it is the board's control list and that the HV keeps the official proof.

- [ ] Write failing specs: grouping and sorting, filters combined, umlauts in the sorting, guard and nav entry with and without the permission, presets, account change and 403 clear the page.
- [ ] Implement; stories: filled, empty, no match, failed, narrow; form new, edit, errors, conflict; each with `play`, light and dark.
- [ ] Web tests and stories, commit `feat(web): show the maintenance overview`.

### Task 7: Page of an entry

**Files:** Create `apps/web/src/app/maintenance/{maintenance-entry-page,open-date,close-dialog,outage-form,maintenance-log,log-record}.*` with specs and stories; Modify `app.routes.ts`, catalogs.

**Interfaces:** Consumes `MaintenanceApi`, `FileList`, `RichTextView`, `continueRhythm`, `announceBy`.

- Route `wartung/:id`. Top: fields, note and buttons "Bearbeiten", "Beenden" or "Fortsetzen", "Löschen" (only without a log). Then the open date, then the log, newest first, then the history.
- Open date: due date with "Verschieben" (shows the original one), appointment, outage with "Ankündigen bis" and the tick "Angekündigt am", buttons "Als erledigt eintragen" and "Entfällt".
- The dialog for done asks for day (today), result, note, participants, "Bericht gesehen" (only when expected), and the next date with the suggestion. When dates were skipped it names them: "Diese Termine gelten als nicht erledigt: …". Dropping asks for the reason and the next date.
- Log record: state with icon and word, late or on time, result, note, participants with the date they are deleted, files, "Bericht gesehen" as a button until it is, "Korrigieren", and "Zurücknehmen" on the one that can be reopened. "Frühere Durchführung eintragen" above the log.
- After every action the focus goes to a sensible place, and a live region says what happened. A removed announcement is said in a visible notice.

- [ ] Write failing specs and `play` tests: each rule above; the suggestion follows the chosen day; "done according to the HV" turns into "report seen"; double click sends once; a conflict keeps what was typed; all of it without a mouse.
- [ ] Implement; stories: open, with outage, overdue, long log, ended, empty, narrow.
- [ ] Web tests, stories, `pnpm build` (note the initial bundle), commit `feat(web): log maintenance executions`.

### Task 8: Help, tour, end-to-end tests, changeset

**Files:** `packages/shared/src/help/{registry,hints,tour}.ts`, help and tour catalogs in all languages, `e2e/screenshots/shots.ts`, `e2e/tests/{maintenance,a11y,tour}.spec.ts`, `docs/agents/security.md` (the permission), `.changeset/maintenance-entries.md`.

- [ ] Guides with the permission `maintenance.manage`: "Wartungen anlegen" and "Durchführungen protokollieren", the second with announcing an outage, taking back and the ten years. Glossary: maintenance, inspection, own check, interval. Hints at "laut Hausverwaltung erledigt" and "Bericht gesehen". One screenshot each of overview and entry. Tour step on the sidebar entry and on the link of the projects page.
- [ ] e2e, with names no other spec uses: create a quarterly entry, set an appointment and an outage, announce it, move it and see the tick go, log it as done with a PDF, mark the report as seen, see the next date; take one back; keyboard only; a person with the role HV and one with Hauspersonal find neither entry nor page nor API answer nor file; axe in light and dark; phone project.
- [ ] Changeset: `@wegweiser/api` and `@wegweiser/web` minor. Never list `@wegweiser/shared`.
- [ ] `pnpm run ci`, commit `docs: add help for maintenance`.

## Delivery

One pull request that closes the issue of this plan. The migrations only add tables, and nothing has to be set up. Afterwards the board enters its installations by hand, with the intervals the HV names.
