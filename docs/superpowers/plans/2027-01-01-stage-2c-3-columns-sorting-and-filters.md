# Stage 2c-3: Columns, Sorting and Filters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People see the custom fields of a project as columns of its task list, and sort and filter list and board by them, including work that lies in sub-tasks.

**Architecture:** `GET /projects/:id` also delivers the fields of the project and the values of its tasks and sub-tasks, already without what the reader must not know. Sorting and filtering run in the browser on that answer, as sorting and "open, done, all" do today, so a filter cannot reveal more than the answer holds. The logic is pure functions; two small root services keep the choices: columns and sort on the device, filters in memory only.

**Tech Stack:** NestJS, Drizzle/Postgres, zod/mini in `packages/shared`, Angular (signals, zoneless), Vitest, Storybook, Playwright. No new dependency, no migration.

**Spec:** `docs/superpowers/specs/2026-12-31-stage-2c-custom-fields-and-service-providers-design.md`, sections 2, 6, 7 and 8.

## Global Constraints

- **Columns:** the person chooses which fields are columns. Until then the first two are shown. Choosing none is a choice too. Kept on the device per person and project. On narrow screens the chosen fields are labelled lines in the row.
- **Sorting:** by any custom field, in both directions; tasks without a value come last in both. Options sort in their own order. A sort by a custom field is remembered for its project only; the standard sorts stay one choice for all projects.
- **Filtering** by any field: one or several options, people or companies; a company field also by trade, only with `providers.manage`; text by what it contains; numbers, amounts and dates from and to, both included; and "empty" for all types. One filter per field; all filters must match.
- **Sub-tasks:** columns and sorting use the task's own values. A filter also finds sub-tasks: the task then appears and names the sub-task that matches. All filters must match on the same task or sub-task. "Empty" looks at the task only, so while one filter is "empty", sub-tasks are not searched.
- "Open, done, all" and "only mine" stay remembered and look at the task, as today. A matching sub-task is named whether it is done or not, and a done one says so in a word: otherwise done work inside an open task would appear under neither choice.
- Sorting and filtering apply to list and board. Active filters are always visible above both, with one button to clear them. They end when the app is closed or loaded again, and with the account.
- **Amounts and contact details:** without `amounts.read` the answer has no trace of an amount field, neither its name nor an id or a value. A company is `{ id, company, archived }` for everyone. Trades come only from the existing provider list, requested only when someone with `providers.manage` filters a company field.
- **Not in this plan:** fields on board cards and on "Meine Aufgaben", sums of a column, editing in the list, the new dropdown menu (#191), the button "Neue Aufgabe" (#190).
- Everything works without a mouse. German is the source language ("du"); every component has a story; examples are invented. The initial bundle stays under the 600 kB warning (595.60 kB before this plan).

## Review Focus

- A filter hides work without saying so: a field or option is deleted, or a right is lost, while its filter is active. What no longer exists does not filter, and disappears from the line of active filters (task 3).
- A person adds a task while a filter is active, and it does not show up: the message says that the filter hides it (task 5).
- Moving and dropping while tasks are filtered or sorted by a field: the order of the hidden tasks stays right, and with a sort by a field there is no "up" and "down" (tasks 4 and 5).
- `1.000` and `12,5` in a range, a start after the end, two long numbers that differ in the last digit: read as in the field of a task, refused in words, compared exactly (tasks 3 and 5).
- A project with many fields and long names, beside an open task and on a phone: the name of the task stays readable and nothing widens the page (task 4).

---

### Task 1: Load the settings texts lazily

**Files:** Create `packages/shared/src/i18n/messages/de/lazy/project-settings.ts`, `packages/shared/src/i18n/project-settings-texts.ts`; Modify `messages/de/projects.ts`, `i18n/translator.ts`, `index.ts`, `apps/web/src/app/projects/project-settings-page.ts`, `docs/agents/i18n.md`; Test `packages/shared/test/translator.test.ts`, the catalog guard, the specs and stories of the settings.

**Interfaces (Produces):** `registerProjectSettingsTexts(): void`, built like `registerHelpTexts()`. `Messages` and the loader of `de` take the new area too, so keys stay typed and the API knows every text.

- All keys that only the settings page and its parts show move, among them `projects.settings.*`, `projects.fields.*` and `projects.options.*`. What another page shows stays, for example `projects.settings.open`: search every key before it moves, also where keys are built from parts.
- `ProjectSettingsPage` registers them in its constructor. Stories and specs that show only a part of the page register them in their own setup.

- [ ] Write failing tests: before registering, the web translator answers a moved key with the key, afterwards with the text; `getTranslator('de')` knows it without registering; the catalog guard covers the new file; no file outside the settings uses a moved key.
- [ ] Implement; describe the second area in "Bundle" of `i18n.md`.
- [ ] `pnpm check && pnpm test`, `pnpm build`: the initial bundle is smaller than 595.60 kB; write the number into the report. Commit `perf(web): load the settings texts lazily`.

### Task 2: Fields and values in the project

**Files:** Modify `packages/shared/src/{fields,projects,decimal}.ts`, `apps/api/src/db/fields-repository.ts`, `apps/api/src/fields/task-fields.ts`, `apps/api/src/tasks/task-views.ts`, `apps/api/src/projects/projects.service.ts`, `apps/web/src/app/projects/testing/example-project.ts` and other examples of a project; Test `packages/shared/test/{fields,decimal}.test.ts`, `apps/api/test/project-fields.test.ts`.

**Interfaces (Produces):**

```ts
// fields.ts
const listFieldSchema; // { id; name; type; options: { id; name }[] }, options empty unless `choice`
const listValueSchema; // discriminated by type: { field: uuid; type; value }, value as in taskFieldSchema but never null
type ListField; type ListValue;
// projects.ts: projectDetailSchema gains
//   fields: ListField[]                     in the order of the project
//   tasks: (TaskSummary & { values: ListValue[]; subtaskValues: SubtaskValues[] })[]
const subtaskValuesSchema; // { id; name; completedAt; values: ListValue[] }, only sub-tasks with a value, in their order
type ListedTask; type SubtaskValues;
// decimal.ts: exact, for the canonical form of decimalSchema
function compareDecimals(a: string, b: string): number;
// fields-repository.ts
readonly valuesOfProject: (projectId: string) => Promise<(ValueRecord & { taskId: string })[]>;
// task-views.ts
function listProjectTasks(db: Db, projectId: string, canReadAmounts: boolean): Promise<Pick<ProjectDetail, 'fields' | 'tasks'>>;
```

- Only existing values travel. Amount fields and their values are left out in one place, before anything is built, with the same rule as `taskFields`; share that code and the lookup of people and companies with it.
- The number of queries does not grow with tasks, fields or sub-tasks.
- `compareDecimals` works on scaled `BigInt`s: up to 18 digits do not fit into a `number`.

- [ ] Write failing tests: every type on a task and a sub-task; a sub-task without values is left out; order of fields, options and sub-tasks; as admin without Beirat and as `house_staff`, the raw body contains neither the id nor the name of the amount field nor its value, also when only a sub-task has one; a company with phone and e-mail shows only its three keys; a person who lost access is marked as in the task; equal query count for 1 and 20 tasks; `compareDecimals` with `-2`/`-10`, `0.1`/`0.09`, `999999999999.999999`/`999999999999.999998`.
- [ ] Run `pnpm exec vp test run packages/shared apps/api`; expect failures. Implement.
- [ ] `pnpm check && pnpm test`, commit `feat(api): deliver field values with a project`.

### Task 3: Sorting, filtering and keeping the choice

**Files:** Create `apps/web/src/app/tasks/{field-sort,field-filter,project-view-settings,field-filters}.ts` with specs, `apps/web/src/app/i18n/folded.ts`; Modify `providers/provider-search.ts` (uses `folded` from there), `tasks/field-display.ts`.

**Interfaces (Produces):**

```ts
// field-display.ts
function fieldOf(field: ListField, values: readonly ListValue[]): TaskField; // for shownValue; null without a value
// field-sort.ts
interface FieldSort { readonly field: string; readonly descending: boolean }
interface Shown { readonly t: Translator; readonly locale: Locale }
function sortByField(tasks: readonly ListedTask[], field: ListField, descending: boolean, shown: Shown): ListedTask[];
// field-filter.ts
type FieldFilter =
	| { readonly kind: 'empty' }
	| { readonly kind: 'oneOf'; readonly ids: readonly string[] } // options, people or companies
	| { readonly kind: 'trade'; readonly trade: string }
	| { readonly kind: 'contains'; readonly text: string }
	// cents as number, a number as decimalSchema, a date as iso; at least one is set
	| { readonly kind: 'range'; readonly from: string | number | null; readonly to: string | number | null };
type Filters = ReadonlyMap<string, FieldFilter>; // by field id
/** The ids of the companies of a trade; null while they are not known. */
type CompaniesOfTrade = (trade: string) => ReadonlySet<string> | null;
interface Match { readonly own: boolean; readonly subtasks: readonly SubtaskValues[] }
function activeFilters(filters: Filters, fields: readonly ListField[], canFilterTrades: boolean): Filters;
function matchOf(task: ListedTask, filters: Filters, tag: string, companies: CompaniesOfTrade): Match | null;
// project-view-settings.ts, root
interface ProjectView { readonly columns: readonly string[] | null; readonly sort: FieldSort | null }
class ProjectViewSettings { of(projectId: string): ProjectView; change(projectId: string, changes: Partial<ProjectView>): void }
function shownColumns(view: ProjectView, fields: readonly ListField[]): ListField[]; // order of the project
// field-filters.ts, root, in memory
class FieldFilters { of(projectId: string): Filters; set(projectId: string, fieldId: string, filter: FieldFilter | null): void; clear(projectId: string): void }
```

- `ProjectViewSettings` follows `ViewSettings`: `SETTINGS_STORAGE`, key `wg.projectView.<personId>.<projectId>`, every invalid part is the default, a blocked storage keeps the choice until the page closes. It stores ids only, never names or values. Unknown ids stay stored but do nothing.
- `FieldFilters` keeps its state per person and drops it as soon as another person, or nobody, is signed in.
- `matchOf` returns null without a match. `subtasks` is filled only when the task itself does not match. Text is compared with `folded`, as one phrase without the blanks around it. While `CompaniesOfTrade` answers null, that filter matches everything; task 5 says so on the page.
- `activeFilters` drops filters of unknown fields, of a kind that does not fit the type, trades without the right, and ids of deleted options; a `oneOf` without ids left is dropped.
- People and companies sort by the name shown, text and names with the collator of the language, ties in the order of the project.

- [ ] Write failing tests for each rule above and of Global Constraints, among them: no value last in both directions for every type; options in their own order, not by name; a limit of a range is included, only `from`, only `to`; two filters matching on two different sub-tasks do not match; one "empty" filter plus one that only a sub-task meets does not match; `STRASSE` finds `Straße`; a deleted field or option stops filtering; a stored sort by an unknown field falls back to the standard sort; damaged storage; two projects and two people do not mix; the filters are gone after signing out and in again.
- [ ] Implement. `pnpm --filter @wegweiser/web test`, commit `feat(web): sort and filter tasks by custom fields`.

### Task 4: Columns and sorting on the page

**Files:** Create `apps/web/src/app/projects/column-chooser.{ts,html,css,stories.ts}` with spec; Modify `projects/{section-view.ts,task-list.html,task-list.css,project-page.html}`, `tasks/task-toolbar.{ts,html,css}`, catalogs, stories and specs of list, board and toolbar.

**Interfaces:** `TaskToolbarComponent` gets the required input `project: ProjectDetail`. `SectionViewDirective` gains `columns: Signal<readonly ListField[]>`, and `Row` gains `values: readonly { readonly field: ListField; readonly shown: ShownValue }[]`, one per column.

- **Sort:** `#task-sort` lists the standard sorts, then the fields in a group "Eigene Felder". Beside it, only for a sort by a field, a button with the direction in words ("Aufsteigend", "Absteigend") that switches it. Choosing a standard sort ends the project's own one. `manual` is true only without a sort by a field, so up, down and dropping on a place work as with the other sorts. The header of the sorted column carries `aria-sort`.
- **Columns:** a button "Spalten" (`aria-expanded`) opens a part of the page below the toolbar, in the flow and not floating, with a checkbox per field; each tick applies at once. Escape closes it and returns the focus to the button. Without custom fields the button, the group and the columns are missing.
- **Table:** the columns come after "Zuständig" and before the actions. Cells use `shownValue` and the mark for archived or inactive; no value is "Keine Angabe" in `wg-small`; numbers and amounts are `num`. The sections keep their columns in line. The task name keeps at least 16rem and every field column 7rem, so that a list with two fields fits beside the open sidebar in a window of 1440 px; what does not fit scrolls inside `wg-table-wrap`, never the page. Stacked, each field is a line with its `data-label`.
- The board sorts the same way and shows no fields.

- [ ] Write failing specs and `play` tests: the first two fields by default, a choice, none, and after a new visit; a deleted column; sort by each type on list and board with both directions; a standard sort chosen in project A leaves the field sort of B; no up and down with a field sort, moving to another section still works; an amount column only where the field is delivered; keyboard only with the focus kept.
- [ ] Implement; stories: no fields, two, eight columns with long names, archived company, all empty, narrow, beside an open task. Check in the stories that the page does not get wider and that columns of two sections start at the same place.
- [ ] `pnpm --filter @wegweiser/web test`, `run test:stories`, commit `feat(web): show custom fields as columns`.

### Task 5: Filters on the page

**Files:** Create `apps/web/src/app/projects/{filter-form,active-filters}.{ts,html,css,stories.ts}` with specs, `projects/filter-text.ts`, `providers/trades-source.ts`; Modify `section-view.ts`, `task-list.html`, `task-board.html`, `project-page.{ts,html}`, `tasks/{task-toolbar,task-name}.{ts,html}`, `tasks/task-actions.ts`, catalogs.

**Interfaces:** Consumes task 3. Produces `filterText(field: ListField, filter: FieldFilter, project: ProjectDetail, shown: Shown): string`; `TradesSource` (root) with `trades(): readonly string[]`, `companies: CompaniesOfTrade`, `failed(): boolean`; `TaskNameComponent` gains the input `found: readonly SubtaskValues[]`, empty by default; `ActionsPage` gains `hidesNew?: () => boolean`.

- **Form:** a button "Filter" in the toolbar opens it like the columns; only one of both is open. First the field, then what fits its type: checkboxes for options, people and companies; "Enthält"; "Von" and "Bis"; and for all "Ohne Angabe". People and companies are those that occur in the project on a task or sub-task, plus those the filter has; nothing is requested for them. With `providers.manage` a company field offers "Firma" or "Gewerk". "Anwenden" sets the filter, closes the form and moves the focus to its entry in the line.
- Numbers and amounts are read with `readTyped` and refused with the texts of the task's fields. A start after the end and an empty form are refused in words. The typed text stays.
- **Line:** always above list and board while a filter is active: one entry per filter with field and condition in words ("Firma: Muster GmbH oder Beispiel AG", "Kosten: ab 100,00 €"), which opens the form for it, a button that removes it, and "Alle Filter löschen". A live region says how many tasks are shown. Removing an entry moves the focus to the next one, else to "Filter".
- **Found sub-tasks:** under the task name, in list and board: "Passt: " and the names as links with the id `task-found-<id>`, a done one with "erledigt". More than three are three and "und {count} weitere".
- **Trades:** `TradesSource` creates `ProvidersApi` only when a trade is offered or filtered, never without the permission. While the list loads, the filter shows all tasks and the line says so; after a failure it offers to try again.
- `noteAdded` says "durch den Filter ausgeblendet" also when a field filter hides the new task.

- [ ] Write failing specs and `play` tests: each type set, changed and removed; two filters; a task found through a sub-task, open and done; filter stays while switching list, board and project and returning; a reload of the data keeps it; the field is deleted meanwhile; `1.000` and `12,5` in German, `12.5` in English, start after end; adding a task under a filter; moving among filtered tasks sends the right index; no request for providers without the permission, and none before a company field is chosen; a failed trade list; the trades of a company change elsewhere in the app and the filter follows; real key presses only, focus never on the page.
- [ ] Implement; stories: form for each type, line with one and with eight filters, no match, sub-tasks found, trades loading and failed, narrow.
- [ ] `pnpm --filter @wegweiser/web test`, `run test:stories`, `pnpm build` (note the initial bundle; over 600 kB is a stop), commit `feat(web): filter tasks by custom fields`.

### Task 6: Help, end-to-end tests, changeset

**Files:** `packages/shared/src/help/registry.ts`, help catalogs in all languages, `e2e/screenshots/{shots,prepare}.ts`, `e2e/tests/{fields,a11y}.spec.ts`, `docs/agents/security.md`, `.changeset/columns-and-filters.md`.

- [ ] Guide `projects-filter` "Aufgaben sortieren und filtern" (topic `projects`): choose columns, sort, filter, several filters together, sub-tasks, "Ohne Angabe", clearing, what is remembered and what ends with the app. Link it from `projects-tasks` and `projects-fields`. One screenshot of the list with columns and a filter.
- [ ] `docs/agents/security.md`: the project answer also carries field values, and where amounts are left out.
- [ ] e2e with names no other spec uses: choose columns, reload, they stay; sort by a field; filter by a company and find a task through its sub-task; after a reload the filter is gone and the sort is not; a person of the Hauspersonal sees no amount in columns, sort, filter or the answer of the API; keyboard only; axe in light and dark; phone project.
- [ ] Changeset: `@wegweiser/api` and `@wegweiser/web` minor. Never list `@wegweiser/shared`.
- [ ] Full CI (`pnpm run ci`), commit `docs: add help for sorting and filtering`.

## Delivery

One pull request that closes #215. No migration and no new setting. An app that is still open in a browser during the deploy keeps working: the answer only gains parts that the old version ignores. With it stage 2c is complete; the point about the settings texts in #213 is done too.
