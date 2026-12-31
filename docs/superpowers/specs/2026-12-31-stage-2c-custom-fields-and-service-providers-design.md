# Stage 2c: Custom Fields and Service Providers – Design

Status: 2026-12-31. Written in a brainstorming with Alex for the stage 2c epic (#168). Points marked **(Alex)** are Alex's decisions; everything else is the builder's call and can be corrected when Alex reviews this document. The main design is `2026-12-01-wegweiser-design.md` (the spec); this document details its stage 2 and builds on the designs of 2a and 2b.

## 1. Intent

In Asana the board uses tags to note the company and the trade of a task. Tags carry no contact details and do not show what a company is working on. 2c replaces them: the board sees which tasks lie with which company, has the contact details at hand, and can add the fields a project needs.

## 2. Goals, non-goals, anti-goals

**Goals**
- One shared list of service providers with their trades and contacts **(Alex)**.
- A provider's page shows its tasks **(Alex)**.
- Each project can get its own fields of a chosen type **(Alex)**.
- The task list can be filtered and sorted by these fields and shows them as columns **(Alex)**.

**Non-goals (2c)**
- Interval, log and evaluation of maintenance: 2d **(Alex)**. It will use the same providers.
- Ratings, contracts, documents, invoices or customer numbers of a provider; merging duplicates; import from Asana.
- Fields shared between projects, calculated fields, required fields, default values, sums of a column.
- Reminders for a date field, notifications about a person field. A person field does not make anyone responsible.
- Custom fields on board cards and on "Meine Aufgaben".

**Anti-goals**
- An amount or a contact detail reaches someone who must not see it, also through a filter, a history entry or a copy of a task.
- Deleting a field or a provider loses data without a warning.

## 3. Approaches

**Where the company is on a task.**
- *A field of the type "Dienstleister" that a project gets when it needs one.* Projects without companies, such as Meetings, stay free of it; a project can have two, such as contractor and planner. **Chosen (Alex).**
- *A fixed field on every task.* Nothing to set up, but it is in the way in most projects.

**How values are stored.**
- *One table for the fields of a project and one for the values, with a column per kind of value.* The database checks references to people, providers and options, and finds the tasks of a provider directly. **Chosen.**
- *One JSON document per task.* Less structure, but nothing protects the references, and every search has to look inside.

## 4. Service providers

| Field | Rule |
|---|---|
| Company | required; a name that exists already is pointed out, not refused |
| Trades | any number; typing suggests the trades in use, a new one is simply typed |
| Contacts | any number, each with name, function, phone and e-mail; only the name is required |
| Phone, e-mail, address, note | optional |

- The trade belongs to the company; on a task only the company is chosen **(Alex)**. A project that wants to note a trade before a company is found adds a choice field for it.
- The people with the roles Beirat and HV see and edit providers **(Alex)**, through a new app permission checked like the others. As with amounts, being an admin alone is not enough.
- Everyone else who can see a project sees only the company's name on its tasks **(Alex)**. Whoever has `write` there chooses from the names of the active companies.
- The page "Dienstleister" is in the sidebar. It lists the companies with trades, main phone and number of open tasks, and has a search over name, trade and contact, a filter by trade, and a switch for archived ones. The tab bar on narrow screens has no room for it next to an admin's entries; there the projects page links to it, for everyone alike.
- A provider's page shows the details, with phone and e-mail as links, and its tasks and sub-tasks: open ones first by due date, then done ones, each with its project. It lists and counts only what the person may see **(Alex)**. Tasks of archived projects are listed too, marked, for everyone with `read` there, but not counted as open. This is a deliberate exception to 2a, which hides archived projects from the lists: what a company did in the past is worth finding.
- Providers no longer used are archived **(Alex)**: they stay on their tasks, marked, and cannot be chosen any more. They can be brought back. A provider that is on no task at all can be deleted, for mistakes; if tasks the person cannot see use it, the app says only that it is still in use.

## 5. Custom fields

- Whoever has `manage` on a project adds, renames, orders and deletes fields in its settings **(Alex)**. A field has a name and a type; the type cannot be changed later.
- Types **(Alex)**:

| Type | Value |
|---|---|
| Text | one line, up to 500 characters |
| Zahl | a number with decimals; the unit goes into the field's name |
| Betrag | euros and cents, shown in the format of the person's language |
| Datum | one concrete date |
| Auswahl | one of the field's options, which have a name and an order |
| Person | one person who can see the project |
| Dienstleister | one company from the list |

- One value per field. A value can always be empty.
- Every field applies to tasks and sub-tasks. It is shown in the open task below the standard fields **(Alex)**; changing a value needs `write`, and each field is saved on its own, as in 2a. Archived projects are read-only.
- A provider field shows the company; for Beirat and HV also its phone and e-mail and a link to its page.
- Deleting a field, or an option in use, first says on how many tasks it has a value and that this cannot be undone. An amount field can only be deleted by someone who may see amounts.
- A person who later loses access or is anonymized is shown as on the standard fields.
- **Duplicating** a task copies text, number, choice, person and provider, but not dates and amounts, which belong to the one job. People and companies that can no longer be chosen are left out.
- The spec puts no limit on the number of fields. A technical limit of 50 per project only guards against mistakes.

## 6. Amounts

- Only people with `amounts.read` (Beirat and HV) see an amount field **(Alex)**. The API leaves the field and its values out for everyone else, and refuses writes. Someone with `manage` but without that right sees in the settings that the field exists, never a value.
- Amounts are costs, so the spec's rule applies: each change goes into the append-only audit history with old and new value, also when a field or task with an amount is deleted. The task shows its own entries, only to people with `amounts.read`. Stored are ids and values, no names. After a task is deleted its entries stay stored; a page to read them is not part of 2c.
- Deleting a task stays a matter of the level `delete`, also with an amount on it: the last value stays in the audit history, and the person is not told of a value they may not see.
- The info-i hint at the type says that amounts belong into this type: a number or text field is visible to everyone in the project.

## 7. List

- The person chooses which fields are columns **(Alex)**. Until then the first two are shown. The choice is kept on the device per person and project. On narrow screens the chosen fields are labelled lines in the row.
- **Sorting** by any field, in both directions; tasks without a value come last. Options sort in their own order. A sort by a custom field is remembered for its project only; the standard sorts stay as they are, one choice for all projects.
- **Filtering** by any field: one or several options, people or companies; a company field also by trade, for Beirat and HV; text by what it contains; numbers, amounts and dates from and to; and "empty" for all of them. Several filters must all match.
- **Sub-tasks:** list and board show tasks, so columns and sorting use the task's own values. A filter also finds sub-tasks: the task then appears and names the sub-task that matches, so no work of a company is missed. All filters must match on the same task or sub-task; "empty" looks at the task only.
- Sorting and filtering apply to the list and the board. Active field filters are always visible with one button to clear them. They end when the app is closed, so nobody misses tasks because of a filter from last week. The existing choices "open, done, all" and "only mine" stay remembered as today.

## 8. Cross-cutting

- **History of a task:** a change of a custom field is noted with person, time and the field's name, without the value (amounts: section 6). The name is shown only while the field exists.
- **Data protection:** contacts can be removed at any time and leave no trace in a history. Three years after a provider was archived, its contacts, phone, e-mail, address and note are deleted automatically; company and trades stay, so old tasks remain readable. Same period as for deactivated people. Bringing it back stops the clock.
- **Security:** every route checks permission or project level on the server and validates its input; tests cover no session, wrong role, no access, and that neither amounts nor contact details are in an answer to someone who must not see them.
- **Help:** guides for providers and for custom fields, glossary terms, the hint of section 6; the guided tour names the providers page.
- **Texts, accessibility, tests:** as `docs/agents/i18n.md`, `ui.md` and `testing.md` require. Choosing, filtering and ordering fields work without a mouse.

## 9. Delivery

Three plans, each with its own issue and pull request:

1. **2c-1** Service providers: list, page, archive, retention.
2. **2c-2** Custom fields: settings, values in the task, amounts, tasks on the provider's page.
3. **2c-3** Columns, sorting and filtering.

Each can go live on its own. No project gets fields automatically; the admin adds them.

## 10. Left to the builder

Schema and migrations, API shape, Angular structure, length limits, wording, and whether filtering runs in the browser (as today) or on the server.
