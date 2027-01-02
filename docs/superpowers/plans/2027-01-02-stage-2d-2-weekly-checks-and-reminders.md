# Stage 2d-2: Weekly Checks, Reminders and Start Page Card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The board confirms weekly checks from the house staff's paper list, is reminded by mail of what needs someone, and sees the next points on the start page.

**Architecture:** A weekly entry has no dates. It has periods in which it is checked and one mark per confirmed or dropped week; "missing" is calculated, never stored. Marks confirmed together share a confirmation, which holds the photo. Reminders are one pure function from an entry to what is due, used to create them and to drop stale mails.

**Tech Stack:** NestJS, Drizzle/Postgres, zod/mini in `packages/shared`, Angular (signals, zoneless), Vitest, Storybook, Playwright. No new dependency, no new cron schedule.

**Spec:** `docs/superpowers/specs/2027-01-02-stage-2d-maintenance-design.md`, sections 4, 6, 7, 8 and 10.

## Global Constraints

- Every maintenance route needs `maintenance.manage` (role Beirat only) and is tested with no session, wrong role, foreign `Origin` (writes) and invalid input.
- A week runs Monday to Sunday and is named by its Monday, `yyyy-MM-dd`, Berlin. It belongs to the month of its Sunday and to the year of its ISO calendar week.
- An unconfirmed week is "not entered yet" until the 10th of the next month; from then on it is missing.
- Dropping needs a reason. A week with a defect needs a note. No names of the house staff are asked for.
- The photo is optional. Same file types, 25 MB, storage and download rules as 2b. It is deleted ten years after the latest week it belongs to; weeks and results stay.
- Reminders follow each person's setting (immediate, digest, off), go to the responsible people (without one, the whole board), name the entry and link only, and are sent once per date by the existing morning job. A late one is sent the next morning.
- Names of entries, files and notes appear in no log line, URL or error.
- German is the source language ("du"); every component has a story; examples use invented data only.
- The initial bundle is at 593.5 of 600 kB. No task may raise the warning: new pages, dialogs and the card load lazily; check the web build in every web task.
- Not in this plan: evaluation, tasks from defects, comments, entries on the provider's page (2d-3); repairing past and "not done" rows (#228).

## Decisions of this plan

The design leaves these open. Each can still be changed.

1. "Every week" and other rhythms cannot be switched into each other. End or delete the entry and create a new one.
2. A weekly entry expects no report and no outage.
3. A confirmation can be taken back per week, so no weekly mark is unrepairable. The photo goes when its last week is taken back.
4. Weeks of the running week may be confirmed, future ones not.
5. After ending, the running week no longer counts. Resuming starts a new period; the gap is never missing.
6. A reminder is sent once per entry and date, not again for a person who becomes responsible later.
7. Executions added as past ones cause no report reminder.

## Review Focus

- Turn of the year: week 53, and a week whose Monday is in December and Sunday in January (month January, year by ISO week).
- First start after the deploy and repeated runs: every due reminder goes out once, also after a second run the same morning.
- Between creation and the digest the date is done, the entry ended or the person loses the role: no mail.
- The photo upload fails after the weeks were confirmed: the confirmation stays and the photo can be added again.
- Two board members confirm overlapping weeks: the second is told and nothing is written for them.

---

### Task 1: Week rules and contracts in `packages/shared`

**Files:** Create `src/maintenance-weeks.ts`, `test/maintenance-weeks.test.ts`; Modify `src/maintenance.ts` (or a new `src/maintenance-weekly.ts` for the new schemas, as `maintenance.ts` is at 405 lines), `src/maintenance-status.ts`, `src/api.ts`, `src/index.ts`.

**Interfaces (Produces):**
- `weekStartOf(day: string): string`, `isoWeekOf(week: string): { year: number; week: number }`, `weeksOfYear(year: number): string[]`, `missingFrom(week: string): string` (the 10th after the month of the Sunday).
- `WeekPeriod = { from: string; to: string | null }` (`to` is the last week that counts); `WeekMark = { week: string; state: 'confirmed' | 'dropped'; result: ExecutionResult | null; note: string | null; reason: string | null; confirmationId: string | null }`; `WeeklyLog = { periods: WeekPeriod[]; marks: WeekMark[] }`.
- `WeekStatus = 'confirmed' | 'dropped' | 'missing' | 'pending' | 'ahead' | 'inactive'`; `weekStatus(week, log, today): WeekStatus`; `missingWeeks(log, today): string[]`; `yearSummary(log, year, today): { confirmed: number; total: number; missing: string[] }` (`total` = confirmed plus missing).
- `needsAppointment(interval)` exported from `maintenance-status.ts`.
- `interval` accepts `{ unit: 'week', count: 1 }`; `isWeekly(interval): boolean`. Create and update refuse `reportExpected` or `announceDays` on a weekly entry.
- `confirmWeeksSchema { revision, weeks: { week, result, note | null }[] }` (1 to 106, no week twice, note required for `defect_found`), `dropWeeksSchema { revision, weeks: string[], reason }`, `resetWeeksSchema { revision, weeks: string[] }`.
- `ListedMaintenance.weekly: WeeklyLog | null`; `MaintenanceDetail.confirmations: { id; createdAt; createdBy: PersonRef; files: Attachment[] }[]` and `confirmationId?: string`; event kinds `weeks_confirmed`, `weeks_dropped`, `weeks_reset` with `weeks: string[]`.

- [ ] Failing tests:
```ts
expect(weekStartOf('2027-01-03')).toBe('2026-12-28');
expect(isoWeekOf('2026-12-28')).toEqual({ year: 2026, week: 53 });
expect(weeksOfYear(2026)).toHaveLength(53);
expect(missingFrom('2026-12-28')).toBe('2027-02-10'); // Sunday 3 January
expect(missingFrom('2027-01-25')).toBe('2027-02-10'); // Sunday 31 January
expect(weekStatus('2027-01-25', log, '2027-02-09')).toBe('pending');
expect(weekStatus('2027-01-25', log, '2027-02-10')).toBe('missing');
```
plus: `ahead` for a later Monday, `inactive` outside every period and between two, the schemas' refusals above, `count: 1` weeks now accepted.
- [ ] Implement; `pnpm exec vp test run packages/shared` passes. Commit `feat(shared): add weekly check rules`.

### Task 2: Tables and weekly entries in the API

**Files:** Modify `apps/api/src/db/maintenance-tables.ts`, `db/maintenance-repository.ts`, `maintenance/maintenance.service.ts`, `maintenance/maintenance-views.ts`; Create `db/maintenance-weeks-repository.ts`, the migration, `apps/api/test/maintenance-weeks.test.ts`.

**Interfaces (Produces):** tables `maintenance_week_periods` (`entry_id` cascade, `from_week`, `to_week` null; one open per entry), `maintenance_weeks` (primary key `entry_id, week`; checks as `WeekMark`; `marked_by`, `marked_at`), `maintenance_confirmations` (`id`, `entry_id` cascade, `created_by`, `created_at`); `maintenance_files.date_id` nullable, new `confirmation_id` (cascade), check exactly one of the two. `createMaintenanceWeeksRepository(db)` with `logsOf(entryIds): Promise<Map<string, WeeklyLog>>` and the writes of tasks 2 and 3.

- [ ] Failing route tests: create weekly with `due` on a Wednesday stores the Monday, no open date, past weeks allowed; list and detail carry `weekly`; update between weekly and another unit → 409 `maintenance_rhythm_fixed` (new code in `API_ERROR_CODES`, with its German text); `end` sets `to` to the week before the running one (period removed when it would be empty); `resume` opens a period at `max(weekStartOf(due), to + 7 days)`; delete works without marks, 409 `maintenance_logged` with one; a single-date entry is unchanged.
- [ ] Implement; `pnpm exec vp test run apps/api` passes. Commit `feat(api): add weekly maintenance entries`.

### Task 3: Confirm, drop, take back, photo, retention

**Files:** Create `apps/api/src/maintenance/maintenance-weeks.{controller,service}.ts`; Modify `maintenance-files.{controller,service}.ts`, `db/maintenance-files-repository.ts`, `db/maintenance-retention.ts`, `retention/retention-rules.ts`, `docs/operations.md`.

**Interfaces (Produces):** `POST :id/weeks/confirm` (answer has `confirmationId`), `POST :id/weeks/drop`, `POST :id/weeks/reset`, `POST confirmations/:id/files`; the routes `files/:id…` serve both owners. All week routes go through `changeEntry`.

- [ ] Failing tests: confirm writes one confirmation and its marks; a marked week → 409 `maintenance_date_closed` and nothing written; a future week or one outside the periods → 400; two calls with the same revision → the second 409 `maintenance_changed`; drop; reset removes marks, and a confirmation without marks goes with its file rows and stored files (after the commit); history events name the weeks; upload, confirm, download and delete of a photo; nightly cleanup keeps a confirmation's file; retention deletes it only when `latest week + 6 days` is before `maintenanceCutoff`, keeps marks and raises the revision.
- [ ] Implement; `docs/operations.md`: no rollback behind this release once a week was confirmed or dropped. Commit `feat(api): confirm weekly checks`.

### Task 4: Form and entry page

**Files:** Modify `apps/web/src/app/maintenance/{maintenance-draft,maintenance-dialog,maintenance-entry-page,maintenance-api,history-text,interval-text}.*`, `files/{file-owner,attachment-uploads}.ts`, catalogs; Create `week-strip.{ts,html,css}`, `confirm-weeks-dialog.{ts,html}`, `drop-weeks-dialog.{ts,html}`, `weekly-section.{ts,html}` with specs and stories.

**Interfaces (Produces):** `MaintenanceApi.confirmWeeks/dropWeeks/resetWeeks(id, request): Promise<ApiResult>`; `FileOwner.kind` gains `'confirmation'`.

- Form: "every week" can be chosen for a new entry; the date is then "Erste Woche", report and outage are hidden and sent as false and null. Editing offers only units that keep the kind of rhythm and says why.
- Page of a weekly entry: a year chooser and one cell per calendar week with number, icon and word, each selectable by keyboard (a checkbox in a fieldset); "12 von 13 Wochen, es fehlt KW 9"; buttons "Bestätigen", "Entfällt", "Zurücknehmen" act on the selection; taking back asks first and says that note and photo go.
- The confirm dialog lists the chosen weeks, marks those with a defect and their note, and takes the photo in the same form. It confirms first, then uploads to `confirmationId`; a failed upload shows in the confirmation's file list and in the lost saves.
- Below: the confirmations of the year, each with its weeks and `app-file-list`.

- [ ] Failing specs: draft with weekly, fixed rhythm on edit, selection and actions, conflict reloads and keeps the typed note, upload failure after confirm, narrow story. Implement with stories. Commit `feat(web): log weekly checks`.

### Task 5: Overview and start page card

**Files:** Modify `maintenance-groups.ts`, `maintenance-page.*`, `pages/overview-page.{ts,html}`; Create `maintenance/maintenance-card.{ts,html,css}` with spec and stories.

**Interfaces (Produces):** `MaintenanceGroups.weekly: { entry; summary }[]` for the current year; `ToDoLine` becomes a union with `{ entry; weeks: string[] }` for missing weeks, sorted by `missingFrom` of the oldest.

- Overview: "Wöchentlich" between "Nächste 90 Tage" and the places, one line per entry; missing weeks of any year are one line under "Zu tun", also for an ended entry; filters apply; weekly entries show no "next date" in the list by place.
- Card: only with `maintenance.manage`, deferred; the first five lines of `toDo`, "Mehr anzeigen" to `/wartung`, its own text when nothing is open, load problem as the other cards, cleared on account change. It registers the maintenance texts itself.

- [ ] Failing specs: grouping with weekly entries, five of seven lines, empty, no permission (nothing requested), account change. Implement with stories; web build under 600 kB. Commit `feat(web): show what needs someone at the start`.

### Task 6: Reminders

**Files:** Create `apps/api/src/maintenance/{maintenance-reminder-rules,maintenance-reminders}.ts`, `db/maintenance-reminders-repository.ts`, the migration, tests; Modify `notifications/{notification-kinds,notification-relevance}.ts`, `jobs/{job-runner,jobs.module}.ts`, catalogs.

**Interfaces (Produces):** table `maintenance_reminders` (primary key `entry_id, kind, key`; entry cascade). `dueReminders(entry: ListedMaintenance, pastDateIds: ReadonlySet<string>, today: string): { kind; key; dateId?; date?; month? }[]`; `MaintenanceReminders.create(now): Promise<string[]>`; kinds `maintenance.{appointment,announce,overdue,report,weeks}` with data `{ entryId, name, key, date? }` and path `/wartung/<entryId>`.

| Kind | Due while | Key |
|---|---|---|
| appointment | open, performer provider or HV, `needsAppointment`, no appointment, `due - 30 <= today <= due` | `dateId:due` |
| announce | open, `announceBy <= today <= outageStart`, not announced | `dateId:outageStart` |
| overdue | open, `today > due` | `dateId:due` |
| report | done, report expected and not seen, `today >= doneOn + 30`, not a past execution | `dateId` |
| weeks | day of month >= 10 and a week of the previous month is missing | `yyyy-MM` |

An ended entry asks for reports only.

- The table, not the notifications, remembers what was sent, because notifications are deleted by retention. Reminder row and notifications are written in one transaction.
- Recipients: the responsible people who are active board members, else all active board members. Like task reminders: from 07:00, `dueAt` just before the digest cutoff.
- Relevance at send time: the entry exists, the recipient would still be chosen, and `(kind, key)` is still in `dueReminders`.
- The morning job runs task and maintenance reminders separately: a failure of one keeps neither the other nor the digest from going out.

- [ ] Failing tests: each row of the table on both sides of its boundary; twice a day creates once; moved due date or outage start creates again; each irrelevance case; mode off; mail text names the entry and link only; a run with 07:00 not reached creates nothing.
- [ ] Implement. Commit `feat(api): send maintenance reminders`.

### Task 7: Help, tour, end-to-end tests, changeset

**Files:** `packages/shared/src/help/*`, help catalogs, screenshots, `e2e/tests/maintenance-weeks.spec.ts`, `e2e/support/maintenance.ts`, `.changeset/weekly-checks.md` (api and web minor).

- Guide `maintenance-weeks` (with the advice to sign the paper list with initials), glossary term "calendar week" if the texts use "KW", the entries and notification guides name the reminders and the card, the maintenance tour step names the start page card.
- e2e: create a weekly entry with a first week in the past, confirm two weeks with a photo by keyboard alone, drop one, take one back, see the missing line on overview and start card; HV sees neither card nor data; run the notifications job and find the mail of an overdue entry; axe light and dark; narrow phone.

- [ ] Write, `pnpm run ci`, look at the new pages in both themes and widths. Commit `docs: add help for weekly checks`.

## Delivery

One pull request that closes #229. The migrations add tables and make `maintenance_files.date_id` nullable; nothing has to be set up.
