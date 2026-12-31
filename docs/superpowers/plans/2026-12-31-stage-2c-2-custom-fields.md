# Stage 2c-2: Custom Fields Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each project gets its own fields, people fill them in on tasks and sub-tasks, amounts stay with Beirat and HV, and a provider's page shows the tasks that lie with the company.

**Architecture:** Three tables: fields of a project, options of a choice field, and values with one column per kind of value, so the database protects the references. A NestJS module `fields` manages them; the detail of a task carries its fields and values. Amount changes go into the append-only audit history, all other changes into the task's history without the value.

**Tech Stack:** NestJS, Drizzle/Postgres, zod/mini in `packages/shared`, Angular (signals, zoneless), Vitest, Storybook, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-31-stage-2c-custom-fields-and-service-providers-design.md`, sections 3 to 6, 8 and 9; section 4 only for the tasks of a provider.

## Global Constraints

- Types: `text` (one line, up to 500 characters), `number` (decimals), `amount` (euros and cents), `date` (one concrete date), `choice` (one of the field's options), `person` (one person who can see the project), `provider` (one company). The type never changes. One value per field; every value can be empty.
- Fields and options are managed with `manage` on the project; values need `write`. An archived project refuses every write (409 `project_archived`). A project or task the person cannot see answers 404.
- **Amounts:** only people with `amounts.read` (`board`, `property_management`; not an admin alone) learn that a task has an amount field. For everyone else `GET /tasks/:id` leaves out the field, its value and its history, and a write answers 404 like an unknown field. Someone with `manage` but without the right sees the field in the settings by name and type, never a value or how many tasks have one, and cannot delete it (403).
- Each change of an amount is an audit entry with old and new value, in the transaction of the change; also when a field, a task or a sub-task with an amount is deleted. Stored are ids and values, no names. Amount changes never go into `task_events`.
- **Contact details never travel with a task:** a provider value is `{ id, company, archived }` for everyone. People with `providers.manage` load phone and e-mail through the existing provider route.
- Deleting a field or an option first says on how many tasks it has a value and that this cannot be undone.
- Duplicating copies text, number, choice, person and provider, not dates and amounts. People and companies that can no longer be chosen are left out.
- At most 50 fields per project and 100 options per field. Names up to 100 characters, not twice in a project or field (compared with `sameName`).
- **Not in this plan:** columns, sorting and filtering (2c-3); fields on board cards and on "Meine Aufgaben"; notifications about a field.
- Every route is tested with no session, too low a level, no access, foreign `Origin` (writes) and invalid input.
- German is the source language ("du"); every component has a story; examples are invented. The initial bundle stays under the 600 kB warning (588.45 kB after 2c-1): if the new texts exceed it, those of the settings load lazily like the help texts (`docs/agents/i18n.md`, "Bundle").

## Review Focus

- A number or an amount as people type it: `1.234,56`, `1234,5`, `1.234`, `12.5` in German, a trailing `€`, a minus. A wrong reading would store a wrong cost, so an unclear text is refused at the field and stays there.
- A field or option is deleted, or a provider archived, while someone has the task open: their next save is refused with a reason, and the other fields still save.
- Someone deletes a field after another person filled it in on more tasks than the dialog said: nothing goes away without the right number.
- A person without `amounts.read` looks for traces of an amount: task, history, copy, deletion, settings, error codes.
- A typed value is not lost when the person closes the task, duplicates it, or loses the right while typing.

---

### Task 1: Contracts in `packages/shared`

**Files:** Create `packages/shared/src/{fields.ts,decimal.ts}`; Modify `tasks.ts`, `providers.ts`, `audit.ts`, `api.ts`, `index.ts`; Test `packages/shared/test/{fields,decimal}.test.ts` and the existing tests of the modified files.

**Interfaces (Produces):**

```ts
// fields.ts
const FIELD_TYPES = ['text', 'number', 'amount', 'date', 'choice', 'person', 'provider'] as const;
const MAX_FIELDS = 50, MAX_OPTIONS = 100, MAX_FIELD_NAME = 100, MAX_FIELD_TEXT = 500;
const MAX_CENTS = 99_999_999_999; // both signs: a credit note is negative
// A number travels as text, so no digit is lost: up to 12 digits before and 6 after the point.
const decimalSchema; // '-12.5'; '007', '1.', '1e3' and '-0' are refused
const createFieldSchema; // { name; type }
const updateFieldSchema; // { name?; index? }, at least one; also for an option
const createOptionSchema; // { name }
const deleteUsedSchema; // { used: number | null }: on how many tasks the dialog said it has a value
const projectFieldsResponseSchema;
// { fields: { id; name; type; used: number | null; options: { id; name; used: number }[] }[] }
const setFieldValueSchema; // discriminated by type, each { type; value: … | null }:
// text: trimmed, one line, empty becomes null; number: decimalSchema; amount: int cents; date: iso date;
// choice, person, provider: a lowercased uuid
const taskFieldSchema; // discriminated by type: { id; name; type; value: … | null }
// choice also has options: { id; name }[]; person: PersonRef; provider: { id; company; archived }
const providerNamesResponseSchema; // { providers: { id; company }[] }
// decimal.ts, for the locales of the app; null when the text is not clearly one number
function parseDecimal(text: string, locale: Locale, places: number): string | null;
function formatDecimal(value: string, locale: Locale): string;
function parseCents(text: string, locale: Locale): number | null;
function formatCents(cents: number, locale: Locale): string; // '1.234,56 €'
```

- `tasks.ts`: `taskDetailSchema` gains `fields: TaskField[]` and `amountHistory: { id; at; actor; field: string | null; before: number | null; after: number | null }[]` (empty without the right); `TASK_EVENT_KINDS` gains `field`, whose event has `fieldName: string | null`, null once the field is gone.
- `providers.ts`: `providerListResponseSchema` holds each provider with `openTasks: int ≥ 0`; `providerTasksResponseSchema` `{ tasks: { id; name; parentName; projectId; projectName; projectArchived; due; completedAt }[] }`.
- `audit.ts`: `task.amount_changed` with `strictObject({ field: uuid, before: int | null, after: int | null })`; `AUDIT_AMOUNT_FIELDS` in the API names `before` and `after`.
- `api.ts`: paths `fields: '/api/fields'`, `fieldOptions: '/api/field-options'`; error codes `name_taken`, `limit_reached`, `usage_changed`, `provider_in_use`.

- [ ] Write failing tests: each type with a value, null, and the value of another type; a text with a line break or a null character is refused; limits at and one over; grouping is accepted only in groups of three, so `1.234` is 1234 and `12.5` is null in German and `12.5` is 12.5 in English; `1.234,56 €` → 123456 cents; `0,1` + formatting round-trips; three decimals are refused for cents.
- [ ] Run `pnpm exec vp test run packages/shared`; expect failures. Implement.
- [ ] `pnpm check && pnpm test`, commit `feat(shared): add custom field contracts`.

### Task 2: Tables and managing fields

**Files:** Create `apps/api/src/db/{field-tables.ts,fields-repository.ts}`, `apps/api/src/fields/{fields.controller.ts,fields.service.ts,fields.module.ts}`, migration `0017`; Modify `schema.ts`, `app.module.ts`, `audit/audit-actions.ts`; Test `apps/api/test/fields.test.ts`.

**Interfaces:** Consumes task 1. Produces:

- `custom_fields(id, project_id cascade, name, type check, position)`; `custom_field_options(id, field_id cascade, name, position)` with a unique `(field_id, id)`.
- `custom_field_values(task_id cascade, field_id cascade, text, number numeric(18,6), cents bigint, date, option_id, user_id → users, provider_id → service_providers)`: primary key `(task_id, field_id)`, a check that exactly one value column is set, a foreign key `(field_id, option_id)` on the options with cascade, no cascade for people and providers, an index on `provider_id`. An empty value has no row.
- The check of `task_events.kind` takes `field`.
- `GET /api/projects/:id/fields` (`manage`, also in an archived project); `POST /api/projects/:id/fields` → `createdResponseSchema`; `PATCH`, `DELETE /api/fields/:id`; `POST /api/fields/:id/options`; `PATCH`, `DELETE /api/field-options/:id`. Changes answer 204 and run like those of sections: lock the project, check the level inside, read again.
- `DELETE` takes `deleteUsedSchema`: 409 `usage_changed` when more tasks have a value now than the person confirmed. An amount field needs `amounts.read` (403) and writes one audit entry per value, `after: null`.
- `used` is null for an amount field without the right. Options only on a choice field (400 `invalid_request`).

- [ ] Write failing tests: the matrix of Global Constraints per route; order after moving and deleting without gaps; `name_taken`, `limit_reached`; a deleted option empties only its values; a value of an option of another field is refused by the database; deletion of an amount field with its audit entries, and 403 plus unchanged rows for an admin without Beirat; `usage_changed`.
- [ ] Implement; `pnpm --filter @wegweiser/api exec drizzle-kit generate` (additive but for the check of the event kinds).
- [ ] `pnpm check && pnpm test`, commit `feat(api): manage the fields of a project`.

### Task 3: Values on tasks

**Files:** Create `apps/api/src/fields/{field-values.service.ts,task-fields.ts}`; Modify `db/audit.ts`, `db/fields-repository.ts`, `fields.controller.ts`, `tasks/{task-views,task-duplicate,tasks.service}.ts`; Test `apps/api/test/field-values.test.ts`, the tests of duplicating and deleting.

**Interfaces (Produces):**

- `PUT /api/tasks/:id/fields/:fieldId` with `setFieldValueSchema`, 204, `write`. 404 for a field of another project; 400 `invalid_request` when the type does not match; 404 for an option that is gone; 409 `not_assignable` for a person who cannot see the project or a provider that is archived or gone. Keeping the present person or provider is always possible. The same value again writes nothing.
- A provider is locked `for share` while it is chosen, so it cannot be archived or deleted in between.
- `taskFields(db, task, canReadAmounts): Promise<TaskField[]>`, in the order of the fields, empty ones included. `amountHistory` comes from the audit history with the names people have now, read only with the right.
- `recordAmountsRemoved(tx, { actorId, projectId, taskIds })`: used before a task is deleted, for it and its sub-tasks. Deleting never tells the person of an amount.

- [ ] Write failing tests: round trip of every type for tasks and sub-tasks; the matrix of Global Constraints; an amount as admin without Beirat: field, value and history are missing, a write is 404, and no log or error holds the value; an audit entry with old and new value, none when nothing changed; the entry and the change roll back together; deleting a task with an amount on a sub-task; a person who lost access and an anonymized one; duplicating with every type; a history entry whose field was deleted.
- [ ] Implement. `pnpm check && pnpm test`, commit `feat(api): store field values of tasks`.

### Task 4: Tasks of a provider

**Files:** Create `apps/api/src/providers/provider-tasks.ts`; Modify `providers.{controller,service}.ts`, `db/providers-repository.ts`, `fields.controller.ts`; Test `apps/api/test/provider-tasks.test.ts`, `providers.test.ts`.

**Interfaces (Produces):**

- `GET /api/providers/:id/tasks` (`providers.manage`): tasks and sub-tasks with the company in any provider field, once each, only of projects the person has a level in, archived projects included and marked. Open ones first by due date (none last), then done ones, newest first.
- `openTasks` in the list counts the open ones among them, without archived projects. The number of queries does not grow with providers or projects.
- `DELETE /api/providers/:id` answers 409 `provider_in_use` when any value names it, also on tasks the person cannot see; the answer does not say where. It locks the row first.
- `GET /api/projects/:id/provider-names` (`write`): id and company of the active providers, by name; empty when the project has no provider field. Nothing else of a provider is in the answer.

- [ ] Write failing tests: two people with different projects get different lists and counts; a company in two fields of one task; archived project; delete in use, unused, and used only in an unseen project; provider names as `house_staff` with `write` (names only), with `read` (403).
- [ ] Implement. `pnpm check && pnpm test`, commit `feat(api): list the tasks of a provider`.

### Task 5: Fields in the project settings

**Files:** Create `apps/web/src/app/projects/{field-settings,field-options,delete-field-dialog}.{ts,html,stories.ts}` with specs, `apps/web/src/app/fields/fields-api.ts`, `fields/testing/`; Modify `project-settings-page.{ts,html}`, `section-settings.ts`, `projects-problem-text.ts`, catalogs, `packages/shared/src/help/hints.ts`.

**Interfaces (Produces):** `FieldsApi`: `fields(projectId)` resource through `ProjectsApi.watch`, `create`, `update`, `remove`, `createOption`, `updateOption`, `removeOption`, `setValue(taskId, fieldId, value)`, each `Promise<ApiResult>`, reloading projects and tasks after success.

- A card "Eigene Felder" after the sections, only with `manage`. Rows behave like the sections: name with "Speichern", "Nach oben", "Nach unten", "Löschen", plus the type as a word. Move what both need out of `section-settings.ts` instead of copying it. A choice field lists its options the same way below it.
- Adding: name and type. The hint `amountField` beside the type says that amounts belong into the type "Betrag", because a number or text field is visible to everyone in the project.
- The dialog for deleting names the field or option, on how many tasks it has a value, and that this cannot be undone. On `usage_changed` it stays open and shows the new number. For an amount field without the right the button is disabled with the reason in words.

- [ ] Write failing specs and `play` tests: add, rename, order and delete by keyboard with the focus kept as for sections; each error code has its text; archived project is read-only; without `manage` nothing is loaded.
- [ ] Implement; stories: empty, all types, amount without the right, archived, narrow.
- [ ] `pnpm --filter @wegweiser/web test`, `run test:stories`, commit `feat(web): manage the fields of a project`.

### Task 6: Fields in the open task

**Files:** Create `apps/web/src/app/tasks/{task-fields,task-field}.{ts,html,css,stories.ts}` with specs, `tasks/field-input.ts`; Modify `task-panel.{ts,html}`, `task-saves.ts`, `lost-saves.ts`, `due-date.ts`, catalogs.

**Interfaces:** `TaskFieldsComponent` (input `task`, `editable`), one `FieldDraft` per field id, saved through the panel's `TaskSaves`. For the panel: `flush(): void` and `unsavedName(): string | null`. `TaskSaves.report` takes the shown name of a field instead of a message key. `isUnfinished` moves to `due-date.ts`.

- Below the standard fields, before the description. Text, number and amount save when left or on Enter; date like the due date; choice, person and provider are selects with an empty first entry. After saving, numbers and amounts are shown formatted; "€" stands in the label of an amount.
- An unclear number is refused with an example in the person's format and stays. A chosen person or company that can no longer be chosen stays in its select, marked with a word.
- With `providers.manage` a provider field shows phone and e-mail as links and "Zum Dienstleister", loaded with `ProvidersApi.provider`; without it only the name, and nothing is requested. While they load or fail, the name stays.
- Reading only: the fields join the list of values, empty ones as "Keine Angabe".
- The history shows field changes, and with the right the amount changes with old and new value, in one list by time.
- Duplicating and closing treat these fields like the others: typed values are saved first, a refused one stops the copy, and what is lost after closing is told with its text. After a refused save because the field is gone, the task loads again.

- [ ] Write failing specs and `play` tests: every type; `1.234,56` and `12.5` in both languages; two fields saved right after each other; a load during typing keeps the typed text; field deleted meanwhile; right lost meanwhile; no request for contact details without the permission; duplicate with a refused field.
- [ ] Implement; stories: all types filled, empty, read-only, errors, amount history, narrow.
- [ ] `pnpm --filter @wegweiser/web test`, `run test:stories`, `pnpm build` (note the initial bundle), commit `feat(web): show and edit custom fields of a task`.

### Task 7: Tasks on the provider pages

**Files:** Create `apps/web/src/app/providers/provider-tasks.{ts,html,css,stories.ts}` with spec; Modify `provider-page.{ts,html}`, `providers-page.{ts,html}`, `providers-api.ts`, `provider-problem-text.ts`, catalogs.

- The page gets a section "Aufgaben" after the contacts: open tasks, then done ones, each with a link to the task, its project, the parent of a sub-task and the due date, overdue marked as in the lists. Tasks of archived projects carry "Archiviert" as a word. Own text for "none yet".
- The list gets a column with the number of open tasks. Both pages load again when they are opened, because tasks change elsewhere.
- Deleting a provider in use shows that it is still in use and offers to archive it instead; nothing says which unseen tasks use it.

- [ ] Write failing specs: order, marks, empty, failed load keeps the details of the provider, reload on opening, `provider_in_use`, a 403 clears the tasks too.
- [ ] Implement; stories: many tasks, none, archived project, narrow.
- [ ] `pnpm --filter @wegweiser/web test`, `run test:stories`, commit `feat(web): show the tasks of a service provider`.

### Task 8: Help, end-to-end tests, changeset

**Files:** `packages/shared/src/help/registry.ts`, help catalogs in all languages, `e2e/screenshots/shots.ts`, `e2e/tests/{fields,providers,a11y}.spec.ts`, `docs/agents/security.md`, `.changeset/custom-fields.md`.

- [ ] Guide `projects-fields` "Eigene Felder nutzen" (topic `projects`): what they are for, setting them up, the types, filling them in, that amounts are seen by Beirat and Hausverwaltung only, what deleting does, what a copy takes along. Extend `projects-providers` by the tasks and by deleting in use, and `projects-tasks` by the fields. Glossary: `customField`. A screenshot of the settings.
- [ ] `docs/agents/security.md`: amounts and contact details never leave the API for someone without the right; which code decides it.
- [ ] e2e: a manager adds a field of each type; a member fills them in; a person of the Hauspersonal with `write` sees neither the amount nor contact details, on the page and in the answer of the API; the company's page lists the task; delete a field in use; keyboard only; axe in light and dark; phone project.
- [ ] Changeset: `@wegweiser/api` and `@wegweiser/web` minor. Never list `@wegweiser/shared`.
- [ ] Full CI (`pnpm run ci`), commit `docs: add help for custom fields`.

## Delivery

One pull request that closes the issue of this plan. The migration only adds tables and widens one check. No project gets fields by itself. On the deploy, an app that is still open in a browser needs one reload: the old version does not know the new entries in a task's history.
