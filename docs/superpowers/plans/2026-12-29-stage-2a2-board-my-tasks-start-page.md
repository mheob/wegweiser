# Stage 2a-2: Board, Duplicating, My Tasks and Start Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People see their tasks on the start page and on "Meine Aufgaben", work on a project as a board, move tasks by dragging, duplicate a task and hear about tasks by e-mail.

**Architecture:** No new table and no migration. The api gains a duplicate route, a "my tasks" read and two notification kinds that are checked for relevance again when they are sent. The web app first loads its pages lazily and moves the tick and move logic out of the list, so that list, board and "Meine Aufgaben" share it.

**Tech Stack:** NestJS, Drizzle, Angular (zoneless, signals), native HTML drag and drop, Storybook, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-28-stage-2a-projects-and-tasks-design.md` (sections 6 to 8; main design: `2026-12-01-wegweiser-design.md`)

## Global Constraints

- Test first, small commits, Conventional Commits; `pnpm run ci` before the pull request. Run `pnpm run gen` first on a fresh checkout.
- Every visible text is a message key with German source and English; everyone is addressed with "du"; no emojis.
- `wg-*` classes and tokens only; no hex or px in app CSS; 44 px targets; everything by keyboard; status with icon and word.
- Nobody sees a project or task without a right to it, also not through "Meine Aufgaben", counts or e-mails. No access answers 404.
- An archived project is read-only and leaves "Meine Aufgaben", counts and reminders.
- Duplicating needs `write` and copies name, description, responsible, involved, priority and sub-tasks; the copies are open and have no due date.
- A notification names the task and links it, nothing else. Both kinds follow the person's setting.
- Dragging is never the only way: every drag has the same move in the "Verschieben" menu.
- The tab bar below 960 px holds at most four entries.
- At most `MAX_DAILY_WAKE_UPS` job times a day; this plan adds no job and no schedule.
- The repository is public: invented example data only.

## Builder's calls in this plan

- "Meine Aufgaben" lets you tick tasks off where you have `write`; the start page only lists them.
- A task opened from "Meine Aufgaben" or the start page shows beside its project as before; closing returns to where it was opened.
- A copy keeps the name. People who may no longer be chosen are left off the copy.
- The due reminder is created by the morning digest job, once per person, task and date. A task that gets today's date after that run gets no reminder.

## Review Focus

1. A person loses access, is no longer responsible, or the task is done, deleted or its project archived between the change and the sending: no e-mail. (Task 5)
2. The digest job runs twice on one morning (both UTC hours in summer): one reminder. (Task 6)
3. After a new deployment a page file of the old one is gone: the app loads again once instead of doing nothing on a click. (Task 1)
4. Something else than a task is dropped on a column (a file, selected text), or the task dragged was deleted meanwhile: nothing moves; for the deleted one the page says so and reloads. (Task 7)
5. A very long task or project name without spaces on board cards and start page cards at 320 px with large text: it wraps, the page does not scroll sideways. (Tasks 8, 10)

## File structure

- `packages/shared/src/tasks.ts`, `api.ts`: duplicate and "my tasks" contract.
- `apps/api/src/tasks/`: `task-duplicate.ts`, `my-tasks.controller.ts`, `my-tasks.ts`, `task-notifications.ts`, `task-reminders.ts`.
- `apps/api/src/notifications/notification-relevance.ts`.
- `apps/web/src/app/tasks/`: `task-actions.ts`, `drag-move.ts`, `task-subtasks.ts`, `duplicate-dialog.ts`, `my-tasks-page.ts`, `my-tasks-api.ts`.
- `apps/web/src/app/projects/task-board.ts`; `apps/web/src/app/pages/overview-page.*`.

---

### Task 1: Load pages lazily

**Files:** Modify `apps/web/src/app/app.routes.ts`, `app.config.ts`, create `apps/web/src/app/shell/reload-on-missing-chunk.ts` with spec.

**Interfaces (produces):** pages behind the shell and the help use `loadComponent`/`loadChildren`; sign-in, invitation, setup and the shell stay eager. `reloadOnMissingChunk(error: NavigationError, reload: (url: string) => void, storage: Storage | null): void`, registered with `withNavigationErrorHandler`.

- [ ] Specs: a failed dynamic import reloads the target address once; a second failure for the same address within one minute does not reload; any other navigation error does not reload.
- [ ] See them fail; implement; convert the routes; `ng build` shows no budget warning for `initial` (under 500 kB).
- [ ] Run the web tests and `csp.spec.ts`; commit `perf(web): load pages when they are opened`.

### Task 2: Share the task actions

**Files:** Create `apps/web/src/app/tasks/{task-actions.ts,task-subtasks}` with specs (and a story for the component); modify `projects/task-list.ts`, `tasks/task-panel.ts`.

**Interfaces (produces):** `TaskActions`, provided per component: `tick(task: {id, name}, done: boolean)`, `move(task, to: {sectionId?: string; index: number})`, `add(sectionId, name)`, and signals `ticks`, `moving`, `problems`, `notice`; `see(tasks: readonly TaskSummary[])` ends what a load shows. `<app-task-subtasks [task] [editable] />` takes the sub-task block out of the panel.

This task changes no behaviour: the existing list and panel specs stay as they are and pass.

- [ ] Write specs for `TaskActions` (tick stays until a load shows it; one move at a time; new tasks sent in order), see them fail, move the code over, see all web tests pass.
- [ ] Commit `refactor(web): share the task actions`.

### Task 3: Duplicating in the API

**Files:** Modify `packages/shared/src/tasks.ts` and test, `apps/api/src/tasks/tasks.{controller,service}.ts`; create `tasks/task-duplicate.ts`; test `apps/api/test/task-duplicate.test.ts`.

**Interfaces (produces):** `duplicateTaskSchema` `{ sectionId?: string }`; `POST /tasks/:id/duplicate` → `CreatedResponse`. A task needs `sectionId` and goes to the end of it; a sub-task takes none and goes to the end of its parent.

- [ ] Tests: the copy has name, description, priority, responsible persons and roles, involved and the sub-tasks in order; copy and sub-copies are open with `due: null` and a `created` event, the original is unchanged; a person without access or deactivated is left off; missing or extra `sectionId` → 400; a section of another project → 404; `comment` level → 403; archived → 409; no session → 401; foreign `Origin` → 403; no access → 404.
- [ ] See them fail; implement in one transaction with the project locked; see them pass.
- [ ] Commit `feat(api): duplicate a task`.

### Task 4: "My tasks" in the API

**Files:** Modify `packages/shared/src/{tasks,api}.ts`; create `apps/api/src/tasks/{my-tasks.controller,my-tasks}.ts`; test `apps/api/test/my-tasks.test.ts`.

**Interfaces (produces):** `API_PATHS.myTasks: '/api/my-tasks'`; `GET /my-tasks?involved=true&done=true` → `{ tasks: MyTask[] }` with `type MyTask = TaskSummary & { projectId: string; projectName: string; level: AccessLevel; parentName: string | null }`. Order: open before done; open by due (none last), then priority high first, then name; done newest first, at most 100.

- [ ] Tests: tasks and sub-tasks where the person is responsible by name or through one of their roles; involved only with `involved=true`; done only with `done=true`; nothing from a project without access, also when the person is still on the task; nothing from an archived project; the order above; `level` is the person's level; no session → 401.
- [ ] See them fail; implement; see them pass.
- [ ] Commit `feat(api): list the tasks of a person`.

### Task 5: Notification when someone makes you responsible

**Files:** Modify `notifications/{notification-kinds,notification-dispatcher,notifications.module}.ts`, `tasks/{tasks.service,task-duplicate,tasks.module}.ts`, catalogs; create `tasks/task-notifications.ts`, `notifications/notification-relevance.ts`; test `apps/api/test/task-notifications.test.ts`.

**Interfaces (produces):** kinds `task.assigned` (data `{ taskId: uuid, name: string }`) and `task.due` (`{ taskId, name, due: 'YYYY-MM-DD' }`), `subject: { type: 'task', id }`, path `/aufgaben/<id>`. `responsiblePeople(tx, task): Promise<string[]>`: persons and members of the roles, only those who may be chosen in the project. `irrelevantDeliveries(db, deliveries): Promise<Set<string>>`, used by the dispatcher beside the existing skip reasons.

- [ ] Tests: adding a person or a role notifies the new ones only (not who was responsible before through either way, not the actor, nobody without access); duplicating notifies for the copies and an immediate person gets one mail; the mail names the task and links it, without description or project; with the setting `off` nothing goes out; `irrelevantDeliveries`: lost access, no longer responsible, task done or deleted, project archived → skipped, at once and in the digest; `roles.changed` is unaffected.
- [ ] See them fail; implement (`notify` inside the change's transaction, `sendNow` after the commit); see them pass.
- [ ] Commit `feat(api): tell people when they become responsible`.

### Task 6: Reminder on the due date

**Files:** Create `tasks/task-reminders.ts`; modify `jobs/{job-runner,jobs.module}.ts`, `db/notifications.ts`; test `apps/api/test/task-reminders.test.ts`.

**Interfaces:** consumes Task 5. `TaskReminders.create(now: Date): Promise<string[]>`; does nothing before 07:00 in Berlin. The `notifications-digest` job calls it, sends the ids with `sendNow`, then runs the digest; its counts gain `reminders`. Each reminder has `dueAt` one millisecond before `berlinDigestCutoff(now)`, so that the same run's digest holds it.

- [ ] Tests with a fixed `CLOCK`: open tasks and sub-tasks due today in active projects remind their responsible people; done, other days, archived → none; a second run on the same day creates nothing, a changed date on a later day does again; summer and winter time (05:00 and 06:00 UTC); a daily person finds it in the digest of the same morning, an immediate person gets a mail.
- [ ] See them fail; implement; see them pass.
- [ ] Commit `feat(api): remind of tasks that are due today`.

### Task 7: Drag to move in the list

**Files:** Create `apps/web/src/app/tasks/drag-move.ts` with spec; modify `projects/task-list.*`, its stories.

**Interfaces (produces):** a directive pair `appDragTask` (draggable task, only when the person may write) and `appDropTasks` (drop zone of one section), own MIME type `application/x-wegweiser-task`; `indexBeforeDrop({ all, id, before }): number` in `task-view.ts`, `before: null` meaning the end.

- [ ] Specs: `indexBeforeDrop` counts hidden tasks; dropping before a row in manual order moves there; with another sort only the section changes; foreign drag content is ignored; a drop while a move is running does nothing; a 404 shows the problem and reloads; no draggable rows for `read` or archived.
- [ ] See them fail; implement; story with `play`; see them pass.
- [ ] Commit `feat(web): move tasks by dragging`.

### Task 8: Board view

**Files:** Create `apps/web/src/app/projects/task-board` with spec and stories; modify `project-page`, `tasks/view-settings.ts`.

**Interfaces:** consumes `TaskActions`, the drag directives, `sortTasks`. `TaskViewSettings` gains `view: 'list' | 'board'` (default `list`). `<app-task-board [project] />`; sort, filter and "only mine" move to a toolbar that list and board share.

- [ ] Specs: tabs "Liste" and "Board" (tab pattern with arrow keys), the choice is kept per person; one column per section with a count; a card shows name, due date with overdue mark, priority, responsible, sub-task count; add a task per column; tick off; "Verschieben" menu as in the list; drag between and within columns; `read` has no controls; above 960 px columns side by side and only the board scrolls sideways, below one column after another; long names wrap.
- [ ] See them fail; implement; stories in light, dark, narrow and long names; see them pass.
- [ ] Commit `feat(web): show a project as a board`.

### Task 9: Duplicate in the task panel

**Files:** Create `apps/web/src/app/tasks/duplicate-dialog` with spec and story; modify `task-panel`, `task-subtasks`, `tasks-api.ts`.

**Interfaces:** `TasksApi.duplicate(taskId: string, sectionId: string | null): Promise<ApiResult<CreatedResponse>>`.

- [ ] Specs: "Duplizieren" only with `write`; for a task a dialog asks for the section, the task's own preselected; a sub-task is duplicated at once; success opens the copy and announces it; a refusal stays in the dialog; a double click creates one copy.
- [ ] See them fail; implement; see them pass.
- [ ] Commit `feat(web): duplicate a task`.

### Task 10: "Meine Aufgaben" and the start page

**Files:** Create `apps/web/src/app/tasks/{my-tasks-api.ts,my-tasks-page}` with specs and stories; modify `pages/overview-page.*` (spec, stories), `app.routes.ts` (`meine-aufgaben`), `shell/nav-items.ts` and the tab bar in `shell/`, `tasks/task-route.ts`, catalogs.

**Interfaces:** consumes `GET /my-tasks`, `ProjectsApi.projects`, `TaskActions`. `NavItem` gains `tabBar?: false`. Links to a task pass `state: { from: '/' | '/meine-aufgaben' }`; closing the panel returns there, any other value is ignored.

- [ ] Specs: sidebar shows "Meine Aufgaben" above "Projekte", the tab bar stays at four entries for an admin; the page groups into "Überfällig", "Anstehend", "Ohne Datum" and "Erledigt" (only with the filter), filters "auch beteiligt" and "erledigte"; ticking only with `write`; the card "Meine nächsten Aufgaben" shows the first five open in the same order with project and date and always "Alle ansehen"; the card "Projekte" lists visible, not archived projects with their open count; both have empty, loading and error states; closing a task opened from either returns there with focus on its link.
- [ ] See them fail; implement with `wg-dash` and `wg-span-6`; stories; see them pass.
- [ ] Commit `feat(web): add my tasks and the start page cards`.

### Task 11: Help, end to end, docs

**Files:** Modify `packages/shared/src/help/registry.ts`, help and tour catalogs, `e2e/screenshots/shots.ts`, `e2e/tests/projects.spec.ts`; create `e2e/tests/my-tasks.spec.ts`, `.changeset/<name>.md` (minor, `@wegweiser/api` and `@wegweiser/web`).

- [ ] Guide `projects-my-tasks`; `projects-tasks` gains board, dragging and duplicating; the settings guide names the two new e-mails; the tour step `projects` mentions "Meine Aufgaben"; registry tests green; renew changed screenshots.
- [ ] E2E: a board member finds a task assigned to their role on the start page and on "Meine Aufgaben", ticks it off; switches to the board, moves a card by menu and by drag, duplicates a task; a house staff account sees neither task nor project; axe in light and dark on start page, board and "Meine Aufgaben"; narrow screen with large text has no horizontal scroll (compare with the viewport width, not `window.innerWidth`).
- [ ] Run `pnpm run ci`; expected: all green. Run the e2e in a throwaway Compose project; never reset the default one without the owner's consent.
- [ ] Commit `test(e2e): cover board and my tasks`, `docs: help for board and my tasks`.
