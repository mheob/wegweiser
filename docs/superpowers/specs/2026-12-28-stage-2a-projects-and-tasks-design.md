# Stage 2a: Projects and Tasks – Design

Status: 2026-12-28. Written in a brainstorming with Alex for the stage 2a epic (#166). Points marked **(Alex)** are Alex's decisions; everything else is the builder's call and can be corrected when Alex reviews this document. The main design is `2026-12-01-wegweiser-design.md` (the spec); this document details its stage 2 and changes it where it says so.

## 1. Intent

The board works with tasks in Asana every day: several projects, lists and boards grouped into sections, sub-tasks, a person responsible, a due date and a priority. Stage 2 has to carry that work so that the board can leave Asana. 2a is the foundation every later part builds on: projects with their rights, tasks, both views, and a start page that shows each person what is theirs to do.

Stage 2 is split **(Alex)**:

| Part | Content |
|---|---|
| 2a (#166) | Projects, rights, sections, tasks, sub-tasks, list and board, duplicating, "my tasks", start page cards |
| 2b (#167) | Comments, attachments, retention periods |
| 2c (#168) | Extra columns with field types, service provider master data |
| 2d (#169) | Maintenance plan: interval, next date, a log per execution with the contractor's report, yearly evaluation |

The board cannot leave Asana before 2b, because comments and attachments are used heavily there.

**Change to the spec (Alex):** the property management is still invited only after stage 3, although it works in Asana today. The board accepts maintaining two systems until then.

## 2. Goals, non-goals, anti-goals

**Goals**
- Admins create projects and set rights per role and per person (spec §6).
- Tasks with the spec's standard fields, a description, and sub-tasks.
- A list view and a board view over the same sections.
- Each person sees their next tasks on the start page and all of them on "Meine Aufgaben" **(Alex)**.
- A recurring checklist, such as the six steps of commissioning a contractor, can be copied by duplicating a task **(Alex)**.

**Non-goals (2a)**
- Comments, attachments, pictures on board cards (2b).
- Extra columns, tags, service providers (2c). Recurring tasks and maintenance (2d).
- Workflow templates and approvals (stage 5). Calendar and dates with proposals (stage 3).
- Absences and meetings, which the board also keeps as Asana projects today. Meetings belong to stages 3 and 4; where absences go is open (section 9).
- Import from Asana (spec §3). Search across projects. Rearranging or adding start page cards, private notes.

**Anti-goals**
- Someone sees a project or task they have no right to, also through "Meine Aufgaben", counts or e-mails.
- Entering a task takes more steps than in Asana.
- Anything that can only be done with a mouse.

## 3. Approaches

**Data model (builder's call).**
- *Fixed columns for the standard fields, extra columns added by 2c as their own tables.* Simple queries for filtering, sorting and "my tasks"; 2c has to join its values in. **Chosen.**
- *One generic field model from the start, where standard fields are fields too.* 2c would need less new structure, but every query of 2a would pay for it, and the standard fields never differ.

**Opening a task (Alex).**
- *Beside the list or board on wide screens, its own page on narrow ones.* The person keeps their place. **Chosen.**
- *Always its own page.* Simpler to build and to learn, but each task costs a way back.

## 4. Projects and rights

- A project has a name. Only an admin creates one (`projects.create`). It starts with a copy of `DEFAULT_PROJECT_LEVELS` (`packages/shared/src/access.ts`): Beirat delete, HV write, Admin manage, everyone else nothing.
- Admin always keeps `manage`; that row cannot be lowered. So no project can lock everyone out or be hidden from the admins.
- Level `manage` renames the project, edits its rights per role and per person, and archives it. A person's exception only raises the level (spec §12.2).
- An archived project is read-only and leaves the navigation, "Meine Aufgaben", counts and reminders; `manage` can bring it back. There is no deleting a project in 2a.
- No access means the project and its tasks do not exist for that person: the API answers 404.
- Changes to rights go into the append-only audit history of stage 1c (spec §6).

| Level | Allows in 2a |
|---|---|
| read | see the project, its tasks and their history |
| comment | nothing more until 2b |
| write | create, edit, move, complete, reopen and duplicate tasks and sub-tasks |
| delete | delete tasks; add, rename, order and delete sections |
| manage | name, rights, archive |

## 5. Sections

- A project has named, ordered sections **(Alex)**. A new project starts with "Zu erledigen", "In Arbeit" and "Erledigt" (in the creator's language; after that they are the project's own content and are not translated).
- Tasks are moved and duplicated within their project only. A task's address does not depend on its project, so moving across projects can be added later.
- Every task is in exactly one section. A section with tasks can only be deleted after choosing where they go. A project keeps at least one section.
- Completing a task does not move it, and moving it into "Erledigt" does not complete it, as in Asana today.

## 6. Tasks

| Field | Rule |
|---|---|
| Name | required |
| Description | optional plain text with line breaks; web addresses are links. Not in the spec **(Alex)** |
| Responsible | any number of people and roles; "Hausverwaltung" as a role records their tasks although they are not in the app yet **(Alex)** |
| Involved | any number of people |
| Due | optional, one concrete date, never a range |
| Priority | none, low, medium, high; shown with icon and word |
| Completed | date and person, set by ticking off, cleared by reopening |

- **Sub-tasks** go one level deep **(Alex)** and have the same fields. They have no section and are ordered within their task. Completing a task does not complete its sub-tasks.
- Only people with at least `read` on the project can be chosen. Someone who later loses access or is deactivated stays on the task and is marked; an anonymized person shows as such.
- Anyone who is responsible through a role may complete the task (spec §12.5), provided they have `write`.
- **Duplicating** copies name, description, responsible, involved, priority and the sub-tasks. The copies are open and have no due date. The person chooses the section.
- **Deleting** asks first and says that it cannot be undone. It removes the sub-tasks too.
- **History:** each task shows who created it and who changed responsible, due date, section or completion, and when. Deleting a task leaves an entry in the project's history with its name.
- Two people editing at once: each field is saved on its own, the last write of a field wins.

## 7. Views

**Project, list and board.** Tabs "Liste" and "Board" over the same sections. Both can create a task in a section with just a name, complete a task, and move it to another section or position, by dragging and also by a menu that works with the keyboard. A board card shows name, due date, priority, responsible and the number of sub-tasks. On narrow screens the list stacks its rows and the board shows one column after another.

Sorting (manual order, due date, priority, name) and filtering (open, done, all; only mine) belong to the person, as does the chosen view (spec §6). Open tasks are the default.

**Task.** On wide screens it opens beside the list or board, on narrow ones as its own page **(Alex)**. Every task has its own address.

**"Meine Aufgaben"** **(Alex)**: all open tasks and sub-tasks across projects where the person is responsible, directly or through one of their roles. Grouped into overdue, upcoming by date, and without a date. A filter adds those where they are involved, and done ones.

**Start page** **(Alex: cards, roughly like Asana)**: cards in the `wg-dash` grid below the greeting.
- "Meine nächsten Aufgaben": the first five of "Meine Aufgaben" in the same order, each with its project and date, and a link to the whole list.
- "Projekte": the projects the person can see, each with its number of open tasks.

Stages 3 and 4 add their cards for dates and meetings.

**Navigation.** The sidebar gets "Meine Aufgaben" and "Projekte". The tab bar below 960 px holds at most four entries today, so it gets "Projekte" only; "Meine Aufgaben" is reached there from the start page card. The guided tour gets a step for "Projekte".

## 8. Cross-cutting

- **Notifications** (stage 1c): a new kind when someone else makes you responsible, directly or through a role, and a reminder to the responsible people on the due date of an open task. Both follow the person's setting (immediate, digest, off) and name the task and link only. No e-mail leaves the app until the mail provider is set up (#48). This is enough for the start; later people must be able to choose their e-mails more finely **(Alex)**, tracked in #171.
- **Retention:** tasks are not documents and are not deleted automatically. Periods for attachments come with 2b (#50).
- **Security:** every route checks the project level on the server, validates its input and checks `Origin`; tests cover no session, wrong role and no access to the project (`docs/agents/security.md`).
- **Help** (`docs/agents/help.md`): guides for tasks and for projects and rights, glossary terms and info-i hints.
- **Texts, accessibility, tests:** as `docs/agents/i18n.md`, `ui.md` and `testing.md` require.

## 9. Open, for later parts

- Where absences live (today an Asana project with date ranges, which spec §7 does not allow for deadlines).

## 10. Left to the builder

Schema and migrations, API shape, Angular structure, how dragging is implemented (no new dependency without need), and whether 2a is one plan or two (one issue and pull request per plan).
