# Stage 2a-1: Projects and Tasks Implementation Plan

<!-- cspell:ignore projekte -->

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins create projects with rights and sections; people with rights work on tasks and sub-tasks in a list view and a task panel.

**Architecture:** New Drizzle tables behind repositories in `apps/api/src/db/`, one Nest module each for projects and tasks, one access check (`ProjectAccess`) that every route goes through, shared `zod/mini` schemas in `packages/shared`, Angular pages that follow the people administration's `httpResource` and `ApiResult` pattern.

**Tech Stack:** NestJS, Drizzle, Postgres (PGlite in tests), Angular (zoneless, signals), Storybook, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-28-stage-2a-projects-and-tasks-design.md` (main design: `2026-12-01-wegweiser-design.md`)

**Stage 2a is two plans.** This one is 2a-1. **2a-2** (written after 2a-1 is merged, so that it builds on real interfaces) holds the board view, dragging, duplicating, "Meine Aufgaben", the start page cards and the two notification kinds.

## Global Constraints

- Test first, small commits, Conventional Commits; `pnpm run ci` before the pull request. Run `pnpm run gen` first on a fresh checkout.
- Every visible text is a message key with German source and English; everyone is addressed with "du"; no emojis.
- `wg-*` classes and tokens only; no hex or px in app CSS; 44 px targets; everything by keyboard; status with icon and word.
- Every route checks the project level on the server; no access answers 404 `not_found`, too low a level 403 `forbidden`; writes check `Origin` (existing guard).
- A write to an archived project answers 409 `project_archived`; only restore is allowed.
- Admin always has `manage`; that level cannot be lowered. Creating a project needs `projects.create`.
- New projects copy `DEFAULT_PROJECT_LEVELS` and start with "Zu erledigen", "In Arbeit", "Erledigt" in the creator's language.
- Levels: read = see; write = create, edit, move, complete, reopen; delete = delete tasks and manage sections; manage = name, rights, archive.
- Sub-tasks go one level deep. Due is one date (`YYYY-MM-DD`), "today" means today in `Europe/Berlin`. Priority: `none`, `low`, `medium`, `high`.
- Limits (builder's call): project and section name 1–100 characters, task name 1–200, description at most 10 000.
- The repository is public: invented example data only.

## Review Focus

1. A responsible or involved person loses access or is deactivated: saving another field of the task still works, and the person stays, marked. (Task 5)
2. Someone works on a task or section another person just deleted: 404, the page says so and reloads, nothing is recreated. (Tasks 4, 5, 8)
3. Two moves at once, or an index past the end: positions stay unique and without gaps, no task is lost. (Task 5)
4. A very long name without spaces, and large text on a narrow screen: it wraps, the page does not scroll sideways. (Tasks 7, 10)
5. Rights change while the page is open (level lowered to none): the next request answers 404 and the page shows "not found", not stale data. (Tasks 3, 7)

## File structure

- `packages/shared/src/projects.ts`, `tasks.ts`: schemas and types.
- `apps/api/src/db/project-tables.ts`, `task-tables.ts`, `projects-repository.ts`, `tasks-repository.ts`.
- `apps/api/src/projects/`: `project-access.ts`, `projects.{controller,service,module}.ts`, `sections.controller.ts`.
- `apps/api/src/tasks/`: `tasks.{controller,service,module}.ts`.
- `apps/web/src/app/projects/`: `projects-api.ts`, `projects-page`, `project-page`, `task-list`, `project-settings-page`, `create-project-dialog`.
- `apps/web/src/app/tasks/`: `tasks-api.ts`, `task-panel`, `task-route`, `person-picker`, `due-date.ts`, `view-settings.ts`.

---

### Task 1: Shared contract

**Files:** Create `packages/shared/src/{projects,tasks}.ts` and their tests next to the other shared tests; modify `index.ts`, `api.ts`, `audit.ts`, the message catalogs (error texts).

**Interfaces (produces):**

```ts
type ProjectSummary = { id: string; name: string; level: AccessLevel; archived: boolean; openTasks: number };
type Section = { id: string; name: string };
type PersonRef = { id: string; name: string | null; active: boolean }; // active: may still be chosen
type Priority = 'none' | 'low' | 'medium' | 'high';
type Assignee = { kind: 'person'; id: string } | { kind: 'role'; role: AssigneeRole };
const ASSIGNEE_ROLES = ['board', 'property_management', 'house_staff'] as const;
type TaskSummary = {
  id: string; sectionId: string | null; parentId: string | null; name: string;
  due: string | null; priority: Priority; completedAt: string | null;
  responsible: ({ kind: 'person'; person: PersonRef } | { kind: 'role'; role: AssigneeRole })[];
  subtasks: { total: number; done: number };
};
type ProjectDetail = { id: string; name: string; level: AccessLevel; archived: boolean; sections: Section[]; tasks: TaskSummary[] };
type TaskDetail = TaskSummary & {
  projectId: string; level: AccessLevel; archived: boolean; description: string;
  involved: PersonRef[]; createdBy: PersonRef; createdAt: string; completedBy: PersonRef | null;
  children: TaskSummary[]; history: TaskEvent[];
};
type TaskEvent = { id: string; at: string; actor: PersonRef; kind: 'created' | 'responsible' | 'due' | 'section' | 'completed' | 'reopened'; due?: string | null; section?: string };
type RightsResponse = { roles: Partial<Record<Role, AccessLevel | null>>; people: { person: PersonRef; level: AccessLevel }[] };
// requests: createProject {name}; renameProject {name}; setRights {roles, people:{id,level}[]};
// createSection {name}; updateSection {name?, index?}; deleteSection {moveTo: string|null};
// createTask {name, sectionId} | {name, parentId}; updateTask {name?, description?, due?, priority?, responsible?: Assignee[], involved?: string[]};
// moveTask {sectionId?: string, index: number}
```

`API_PATHS` gains `projects: '/api/projects'`, `sections: '/api/sections'`, `tasks: '/api/tasks'`. `API_ERROR_CODES` gains `project_archived`, `last_section`, `section_not_empty`, `not_assignable`. `AUDIT_ACTIONS` gains `project.created`, `project.renamed`, `project.rights_changed` (data `{ before, after }` of levels, people as ids), `project.archived`, `project.restored`, with strict data schemas (no names).

- [ ] Write schema tests: `createTaskSchema` rejects both or neither of `sectionId`/`parentId`; `updateTaskSchema` rejects `{}`, `due: '2027-02-30'` and a 201-character name, trims names; `setRightsSchema` rejects an `admin` role level other than `manage` and a person twice.
- [ ] Run `vp test run packages/shared`, see them fail; implement; see them pass (catalog guard included).
- [ ] Commit `feat(shared): add project and task contract`.

### Task 2: Tables and repositories

**Files:** Create `apps/api/src/db/{project-tables,task-tables,projects-repository,tasks-repository}.ts`; modify `schema.ts`; generate `apps/api/drizzle/0011_*.sql` (`pnpm --filter @wegweiser/api run db:generate`, then read the SQL); test `apps/api/test/project-tables.test.ts`.

**Interfaces (produces):** tables
`projects(id, name, createdBy, createdAt, archivedAt)`,
`projectRoleLevels(projectId, role, level)`, `projectPersonLevels(projectId, userId, level)`,
`sections(id, projectId, name, position)`,
`tasks(id, projectId, sectionId, parentId, name, description, due date, priority, position, createdBy, createdAt, completedAt, completedBy)`,
`taskAssignees(taskId, userId, role)`, `taskParticipants(taskId, userId)`,
`taskEvents(id identity, projectId, taskId, actorId, kind, data jsonb, occurredAt)`; `taskEvents.taskId` has no foreign key, so entries of a deleted task stay.
`createProjectsRepository(db: Db)` and `createTasksRepository(db: Db)`, each with `transaction()` like `UsersRepository`.

- [ ] Test (as `wegweiser_app`): a task with both or neither of `sectionId` and `parentId` is refused; an assignee with both or neither of `userId` and `role` is refused; deleting a task removes sub-tasks, assignees and participants and keeps its events.
- [ ] See it fail; add the tables with check constraints (`sqlList`) and cascades; generate the migration; see it pass, `migrate.test.ts` too.
- [ ] Commit `feat(api): add project and task tables`.

### Task 3: Project access and projects API

**Files:** Create `apps/api/src/projects/{project-access,projects.controller,projects.service,projects.module}.ts`; modify `app.module.ts`; tests `apps/api/test/{project-access,projects}.test.ts`, `support/projects.ts` (`createProject(app, cookie, name)`).

**Interfaces (produces):**
`ProjectAccess.require(principal: Principal, projectId: string, needed: AccessLevel, options?: { write?: boolean }): Promise<{ level: AccessLevel; archived: boolean }>`: `resolveAccessLevel` with `visibility: 'all'`, `manage` for admins; no level or unknown project → 404; lower level → 403; `write` on an archived project → 409.
Routes: `GET /projects` (only visible ones, archived only for `manage`), `POST /projects`, `GET /projects/:id`, `PATCH /projects/:id`, `POST /projects/:id/archive|restore`, `GET|PUT /projects/:id/rights`, `GET /projects/:id/people` (active people with at least read, for pickers), `GET /projects/:id/history` (deleted tasks: name, actor, time).

- [ ] Tests, one per rule: board sees a new project at `delete`, property management at `write`, house staff gets 404 and an empty list; a person exception raises and never lowers; admin cannot be lowered (400); non-admin `POST /projects` → 403; new project has the three sections in the creator's language; rename, rights and archive need `manage` and write their audit entry in the same transaction; a write on an archived project → 409, restore works; no session → 401; foreign `Origin` → 403; lowering a person to nothing makes their next `GET` 404.
- [ ] See them fail; implement; see them pass.
- [ ] Commit `feat(api): add projects and their rights`.

### Task 4: Sections API

**Files:** Create `apps/api/src/projects/sections.controller.ts`; extend service and repository; test `apps/api/test/sections.test.ts`.

**Interfaces:** `POST /projects/:id/sections`, `PATCH /sections/:id` `{name?, index?}`, `POST /sections/:id/delete` `{moveTo}`; all need `delete`.

- [ ] Tests: write level → 403; reorder keeps positions 0..n-1; deleting a section with tasks and `moveTo: null` → 409 `section_not_empty`; with a target its tasks are appended there in order; the last section → 409 `last_section`; a `moveTo` of another project or a deleted section → 404.
- [ ] See them fail; implement; see them pass.
- [ ] Commit `feat(api): add sections`.

### Task 5: Tasks API

**Files:** Create `apps/api/src/tasks/{tasks.controller,tasks.service,tasks.module}.ts`; test `apps/api/test/tasks.test.ts`.

**Interfaces:** `POST /projects/:id/tasks`, `GET /tasks/:id`, `PATCH /tasks/:id`, `POST /tasks/:id/complete|reopen|move`, `DELETE /tasks/:id`. `GET /projects/:id` (Task 3) now returns the top-level tasks by section and position.

- [ ] Tests: create appends to the section; a sub-task of a sub-task → 400; `PATCH` changes only the sent fields and writes one event per changed responsible or due; newly added people without `read` or deactivated → 409 `not_assignable`, already assigned ones are kept and returned with `active: false`, an anonymized one with `name: null`; roles in `ASSIGNEE_ROLES` are always accepted; complete sets date and person, leaves section and sub-tasks as they are, reopen clears; move clamps the index to the end and leaves no gaps in the positions, also for two concurrent moves; delete needs `delete`, removes sub-tasks and leaves a history entry with the name; every route on a deleted task → 404; comment level cannot write; no session, foreign `Origin`, no access as in Task 3; `GET /projects/:id` counts sub-tasks done of total and `openTasks` counts open tasks and sub-tasks.
- [ ] See them fail; implement (moves renumber the section inside one transaction with the rows locked); see them pass.
- [ ] Commit `feat(api): add tasks and sub-tasks`.

### Task 6: Projects in the web app

**Files:** Create `apps/web/src/app/projects/{projects-api,projects-page,create-project-dialog}` with specs and stories; modify `app.routes.ts` (`projekte`), `shell/nav-items.ts` (group `board`: Übersicht, Projekte with icon `folder`, tour anchor `projects`), `packages/shared/src/help/tour.ts` (step `projects`), catalogs.

**Interfaces (produces):** `ProjectsApi` (root service): `projects` resource, `project(id: Signal<string>)` resource, one method per write returning `ApiResult`, reloading on success, in the shape of `PeopleApi`.

- [ ] Specs: the list shows name and open count; "Projekt anlegen" only with `projects.create`; the dialog keeps itself open with the problem text on a refusal; empty state without projects; nav has four tabs at most for an admin (existing unit test).
- [ ] See them fail; implement with `wg-pagehead`, cards and the dialog pattern of `person-dialog`; stories with `play` and axe; see them pass.
- [ ] Commit `feat(web): list and create projects`.

### Task 7: List view

**Files:** Create `apps/web/src/app/projects/{project-page,task-list}`, `apps/web/src/app/tasks/{due-date.ts,view-settings.ts}` with specs and stories; route `projekte/:id`.

**Interfaces (produces):** `<app-task-list [project]="ProjectDetail" />`; `todayInBerlin(now: Date): string`; `ViewSettings` service storing per person in `localStorage`: `sort: 'manual' | 'due' | 'priority' | 'name'`, `show: 'open' | 'done' | 'all'`, `onlyMine: boolean` (default manual, open, false).

- [ ] Specs: sections in order, each with "Aufgabe hinzufügen" (name, Enter) for `write`; ticking a task completes it and it leaves the default view; an overdue open task shows icon and word, one due today does not; "only mine" includes tasks assigned to one of my roles; "Verschieben" menu moves to another section or up and down by keyboard, hidden when not sorted manually for up and down; no write controls for `read` or an archived project; blocked storage keeps the defaults without errors; a 404 shows the not-found page.
- [ ] See them fail; implement as `wg-table wg-table--stack` per section; stories in light, dark and a long-name case; see them pass.
- [ ] Commit `feat(web): show a project as a list`.

### Task 8: Task panel

**Files:** Create `apps/web/src/app/tasks/{tasks-api,task-route,task-panel,person-picker}` with specs and stories; route `aufgaben/:id`.

**Interfaces:** consumes `ProjectsApi.project`, `TaskDetail`, `GET /projects/:id/people`. `task-route` shows the panel beside the list above 960 px and alone below.

- [ ] Specs: each field saves on its own when left or changed, and shows the refusal next to it without losing what was typed; description keeps line breaks and turns `https://` addresses into links (no `innerHTML`); responsible offers people and the three roles; sub-tasks add, complete, open; history lists events in words; "Löschen" only with `delete`, asks "Das kann nicht rückgängig gemacht werden"; a task deleted elsewhere shows a message and returns to the project; closing returns focus to the row; `read` shows everything without inputs.
- [ ] See them fail; implement; stories; see them pass.
- [ ] Commit `feat(web): edit a task in a panel`.

### Task 9: Project settings

**Files:** Create `apps/web/src/app/projects/project-settings-page` with spec and stories; route `projekte/:id/einstellungen`.

- [ ] Specs: `delete` manages sections (add, rename, move, delete with target); only `manage` sees name, rights (role selects with Admin fixed, person exceptions) and archive or restore, each with confirmation where it hides something; the history of deleted tasks is listed; below `delete` the route leads back to the project.
- [ ] See them fail; implement; stories; see them pass.
- [ ] Commit `feat(web): manage a project`.

### Task 10: Help, end to end, docs

**Files:** Modify `packages/shared/src/help/{registry,hints}.ts`, catalogs, `e2e/screenshots/shots.ts`; create `e2e/tests/projects.spec.ts`, `.changeset/<name>.md` (minor, `@wegweiser/api` and `@wegweiser/web`); modify `docs/agents/security.md` (project level on every route via `ProjectAccess`).

- [ ] Add guides "Aufgaben" and "Projekte und Rechte", glossary terms (Projekt, Abschnitt, verantwortlich, beteiligt) and the info-i hint `projectRights`; registry tests stay green.
- [ ] E2E: an admin creates a project; a board member adds a task, a sub-task, sets responsible and due, moves and completes it; a property management account cannot delete; a house staff account does not see the project; axe in light and dark on list, panel and settings; narrow screen with large text has no horizontal scroll.
- [ ] Run `pnpm run ci`; expected: all green (reset the local stack first only with the owner's consent, `docker compose down -v` deletes the local database).
- [ ] Commit `test(e2e): cover projects and tasks`, `docs: help for projects and tasks`.
