# Stage 2b-1: Editor and Comments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Formatted text for task descriptions and comments on tasks, with e-mails for new comments.

**Architecture:** Text is stored as the editor's document structure (`jsonb`), checked by one zod schema in `packages/shared` that API and web use. The web app renders it with its own Angular template (no `innerHTML`) and loads the Tiptap editor lazily, only where someone writes. Comments are a table of their own behind the existing project levels.

**Tech Stack:** Angular 22 (zoneless, signals), NestJS, Drizzle/Postgres (PGlite in tests), zod/mini, Tiptap 3 (`@tiptap/core`, `@tiptap/pm`, `@tiptap/starter-kit`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-30-stage-2b-comments-and-attachments-design.md` (executors read it too).

## Global Constraints

- Tiptap packages go into the pnpm catalog at the newest release the guards allow (3.35.3 at planning time); no other new dependency.
- Formats, and nothing else: headings 1-3, bulleted and numbered list, bold, italic, underline, struck-through text, link, quote, inline code, code block, line breaks.
- Link protocols: `http`, `https`, `mailto` only.
- Limits: 10,000 characters of text, 1,000 nodes, depth 10, 80,000 bytes of JSON (the API takes bodies up to 100 KiB).
- Never `innerHTML`, `bypassSecurityTrust*` or HTML strings. Tiptap runs with `injectCSS: false`; its few styles live in the component's CSS.
- The only Content Security Policy change allowed: the Trusted Types policy name `ProseMirrorClipboard`, in `apps/api/src/security/content-security-policy.ts` and the dev-server header in `apps/web/angular.json`. If anything else is blocked, stop and report.
- Levels: `read` sees comments; `comment` writes, edits and deletes own; `manage` deletes any. Archived project: comments read-only.
- History entries store ids, never names or text.
- Visible text is a message key, German source, "du"; follow `docs/agents/i18n.md`, `ui.md`, `testing.md`, `help.md`, `security.md`.
- Every component gets a story; every route tests no session, wrong level, no access, foreign `Origin`, invalid body.
- Test data is invented.

## Review Focus

1. Pasting from Word or a web page with tables, images and colors: supported formats stay, the rest is dropped, nothing is blocked by the policy (Task 4).
2. A text over the limits: refused with a message that says it is too long, and the text stays in the editor (Tasks 1, 4, 7).
3. A `javascript:` or `data:` link, typed, pasted or sent to the API: never stored, never clickable (Tasks 1, 3).
4. The task reloads while someone types a description or comment (every change reloads it): the typed text is not replaced (Tasks 3, 4, 7).
5. Only spaces or empty paragraphs: a comment cannot be sent, a description is stored as empty (Tasks 1, 7).

---

### Task 1: The document format in `packages/shared`

**Files:**
- Create: `packages/shared/src/rich-text.ts`, `packages/shared/src/linked-text.ts` (moved from `apps/web/src/app/tasks/linked-text.ts`, with its spec)
- Modify: `packages/shared/src/index.ts`, the imports of `linkedText`
- Test: `packages/shared/test/rich-text.test.ts`, `packages/shared/test/linked-text.test.ts`

**Interfaces (Produces):**
- `type RichText = { type: 'doc'; content: RichBlock[] }`, with `RichBlock`, `RichInline`, `RichMark` exported. Blocks: `paragraph`, `heading` (`attrs.level` 1|2|3), `bulletList`, `orderedList` (`attrs.start`), `listItem`, `blockquote`, `codeBlock`; inline: `text` (`marks?`), `hardBreak`; marks: `bold`, `italic`, `underline`, `strike`, `code`, `link` (`attrs.href`).
- `richTextSchema` (zod/mini, recursive; unknown attributes such as Tiptap's `target` and `rel` are stripped, unknown node or mark types are refused)
- `hasText(doc: RichText): boolean`
- `plainTextToRichText(text: string): RichText | null` (one paragraph per line, empty lines stay empty paragraphs, `https://` addresses become link marks; `null` for blank text)
- `sameRichText(a: RichText | null, b: RichText | null): boolean` (independent of key order: `jsonb` reorders keys)
- `MAX_RICH_TEXT_LENGTH = 10_000`, `MAX_RICH_TEXT_NODES = 1_000`, `MAX_RICH_TEXT_DEPTH = 10`, `MAX_RICH_TEXT_BYTES = 80_000`

- [ ] **Step 1: Write the failing tests** in `rich-text.test.ts`, each with these expectations:
  - `accepts every supported node and mark` → parse succeeds and returns an equal document
  - `strips link attributes other than href` → `{ href }` only
  - `refuses a javascript link` and `data`, and a relative href → `success === false`
  - `refuses an image, a table and an unknown mark` → `false`
  - `refuses a null character` → `false`
  - `refuses each limit by one` (10,001 characters; 1,001 nodes; depth 11; over 80,000 bytes) → `false`; at the limit → `true`
  - `hasText is false for empty paragraphs, spaces and hard breaks`
  - `plain text keeps its lines and links addresses`: `plainTextToRichText('Vor dem Winter.\n\nAngebot: https://example.org/a.')` has three paragraphs, the third with a link mark on `https://example.org/a` and the final `.` outside it; `plainTextToRichText('  \n ')` is `null`
  - `sameRichText ignores key order`
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/shared exec vp test run rich-text` — Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the module; move `linkedText` unchanged.
- [ ] **Step 4: Run** `pnpm --filter @wegweiser/shared exec vp test run` and `pnpm check` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): add the formatted text format`.

### Task 2: Showing formatted text

**Files:**
- Create: `apps/web/src/app/rich-text/rich-text-view.{ts,html,css,stories.ts,spec.ts}`

**Interfaces:**
- Consumes: `RichText` (Task 1)
- Produces: `RichTextViewComponent`, selector `app-rich-text-view`, inputs `value: RichText` (required), `headingOffset: number` (default 3, so level 1 renders as `<h4>` inside the panel; capped at `<h6>`)

- [ ] **Step 1: Failing spec:** renders each node and mark as its element (`h4`, `ul`, `ol start`, `li`, `blockquote`, `pre code`, `strong`, `em`, `u`, `s`, `code`, `br`); a link has `target="_blank"` and `rel="noopener noreferrer"`; text `<img src=x>` appears as text, no `img` in the DOM; nested marks all apply.
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web run test` — Expected: FAIL.
- [ ] **Step 3: Implement** with recursive `ng-template`; whitespace is preserved (`white-space: pre-wrap` on paragraphs and code).
- [ ] **Step 4: Run** the tests, `pnpm --filter @wegweiser/web run test:stories` — Expected: PASS, no accessibility violations.
- [ ] **Step 5: Commit** `feat(web): show formatted text`.

### Task 3: The editor

**Files:**
- Create: `apps/web/src/app/rich-text/rich-text-editor.{ts,html,css,stories.ts,spec.ts}`, `editor-toolbar.{ts,html,css,stories.ts}`, `editor-setup.ts`
- Modify: `pnpm-workspace.yaml`, `apps/web/package.json`, `content-security-policy.ts`, `apps/web/angular.json`, `tools` icon list and sprite if icons are missing, i18n `tasks` catalog or a new `editor.ts` (German and every other catalog)
- Test: the spec above and the existing `apps/api/test/security-headers.test.ts`

**Interfaces:**
- Consumes: `RichText`, `richTextSchema`, `sameRichText`
- Produces: `RichTextEditorComponent`, selector `app-rich-text-editor`
  - inputs: `value: RichText | null`, `label: string` (accessible name), `describedBy: string | null`, `invalid: boolean`
  - outputs: `changed: RichText | null` (on every edit, parsed; `null` without text; a document over the limits is passed on unparsed so the owner's schema check refuses it), `left: void` (focus leaves editor and toolbar), `submitted: void` (`Cmd`/`Ctrl`+`Enter`), `escaped: void` is not needed: `Escape` closes the link form first, else moves focus to the component host and stops the event
  - method: `focus(): void`

- [ ] **Step 1: Add the dependencies** to the catalog and `apps/web`; run `pnpm install`.
- [ ] **Step 2: Failing specs:** emits a parsed document after typing through the editor's commands; emits `null` when emptied; a new `value` while the editor has focus and unsent edits does not replace the content, without focus it does; `left` not emitted when focus moves to the toolbar; `Escape` with the link form open closes only the form; a second `Escape` leaves the editor and the event does not reach the parent; the link form refuses `javascript:alert(1)` with a message; the toolbar is one tab stop, arrow keys move, `Home`/`End` jump, each button has a name and `aria-pressed`.
- [ ] **Step 3: Implement.** `editor-setup.ts` holds the extension list (StarterKit with headings `[1, 2, 3]`, no horizontal rule, links with `openOnClick: false` and only the three protocols). Keys beyond Tiptap's defaults: `Mod-K` link form, `Mod-Shift-C` code block. Buttons in order: text style (paragraph, three headings), bulleted list, numbered list, bold, italic, underline, struck through, link, quote, inline code, code block. Below the editor a `details` "Tastenkürzel" lists the keys.
- [ ] **Step 4: Add `ProseMirrorClipboard`** to `trusted-types` in both places.
- [ ] **Step 5: Run** web tests, stories, `apps/api` security header test — Expected: PASS.
- [ ] **Step 6: Commit** `feat(web): add the rich text editor`.

### Task 4: The description becomes formatted text

**Files:**
- Modify: `apps/api/src/db/task-tables.ts` (new nullable `descriptionDoc` = `description_doc jsonb`; drizzle-kit writes `0012_*.sql`), `tasks-repository.ts`, `task-views.ts`, `task-duplicate.ts`, `tasks.service.ts`, `tasks.controller.ts`, `packages/shared/src/tasks.ts`, `apps/web/src/app/tasks/task-panel.{ts,html,css,stories.ts}`, `testing/example-task.ts`
- Test: `apps/api/test/tasks.test.ts`, `task-duplicate.test.ts`, the panel's specs and stories, `e2e/tests/csp.spec.ts`

**Interfaces:**
- Consumes: Tasks 1-3
- Produces: `TaskDetail.description: RichText | null`; `UpdateTaskRequest.description?: RichText | null`. Reads return `description_doc ?? plainTextToRichText(description)`; a write sets `description_doc` and empties `description`. The old column is dropped in a later release, so the running version keeps working during a deploy.

- [ ] **Step 1: Failing API tests:** a task with only the old plain `description` is read as the converted document; `PATCH` with a document is read back equal; `PATCH` with `null` reads `null`; `PATCH` with a `javascript:` link, an image node or an over-limit text → 400 `invalid_request`; duplicating copies the document, also from an old plain description.
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/api exec vp test run task` — Expected: FAIL.
- [ ] **Step 3: Implement** schema, migration and reads/writes; `maxLength` of the old string schema and the "Links in der Beschreibung" list in the panel go away (links are clickable in the view; with write access the editor's link form opens them).
- [ ] **Step 4: Panel:** readers see `app-rich-text-view`; writers get `@defer (on immediate)` with `app-rich-text-editor`. `FieldDraft<RichText | null>` with `sameRichText`; save on `left` and on flush; a refused text stays; over the limit shows "Der Text ist zu lang." Lost-text reporting after the panel closed gives the plain text.
- [ ] **Step 5: e2e in `csp.spec.ts`:** open a task, paste HTML with a heading, bold, a table, an image and a `javascript:` link through a synthetic clipboard event, leave the editor, reload: heading and bold are there, no `table`, `img` or script link, and `violations(page)` is empty. If a violation names anything but what the Global Constraints allow, stop and report.
- [ ] **Step 6: Run** `pnpm check`, unit, stories; e2e in the throwaway project (`docs/agents/testing.md`) — Expected: PASS; no initial-bundle budget warning.
- [ ] **Step 7: Commit** `feat: format task descriptions`.

### Task 5: Comments in the API

**Files:**
- Create: `packages/shared/src/comments.ts`, `apps/api/src/db/comment-tables.ts`, `comments-repository.ts`, `apps/api/src/tasks/comments.{controller,service}.ts`, migration `0013_*.sql`, `apps/api/test/comments.test.ts`
- Modify: `API_PATHS` (`comments: '/api/comments'`), `TASK_EVENT_KINDS`, `taskSummarySchema`, `taskDetailSchema`, `task-views.ts`, `my-tasks.ts`, `tasks.module.ts`, web test data that builds summaries

**Interfaces (Produces):**
- Table `task_comments(id uuid pk, task_id → tasks cascade, author_id → users, body jsonb not null, created_at, edited_at null)`, index on `(task_id, created_at)`
- `createCommentSchema = strictObject({ body: richTextSchema })`, refined by `hasText`; `updateCommentSchema` the same
- `Comment = { id, author: PersonRef, body: RichText, createdAt: string, editedAt: string | null }`
- `TaskSummary.commentCount: number`; `TaskDetail.comments: Comment[]` (oldest first)
- `TASK_EVENT_KINDS` gains `'commentDeleted'`; `TaskEvent.author?: PersonRef`; event data stores `{ author: userId }`
- `POST /api/tasks/:id/comments` → 201 `{ id }`; `PATCH /api/comments/:id` → 204; `DELETE /api/comments/:id` → 204

- [ ] **Step 1: Failing tests** in `comments.test.ts`:
  - create with `comment` level works (a person raised to `comment` only); `read` → 403; no access → 404; no session → 401; foreign origin → 403; blank or image body → 400; archived → 409
  - detail lists comments oldest first with author and `editedAt: null`; after `PATCH`, `editedAt` set
  - another person's comment: `PATCH` → 403 also for `manage`; `DELETE` → 403 for `delete` level, 204 for `manage`
  - unknown id, or a comment of a project without access → 404
  - deleting records `commentDeleted` with actor and author, and no text anywhere in `task_events`
  - `commentCount` in project, detail and my-tasks answers; deleting the task deletes its comments; duplicating copies none
  - an anonymized author has `name: null`
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** like `TasksService.change`: transaction, lock the project, `ProjectAccess.require(..., 'comment', { write: true })`, then ownership. Counts are one grouped query per request, not one per task. The migration also renews the `task_events` kind check.
- [ ] **Step 4: Run** `pnpm --filter @wegweiser/api exec vp test run`, `pnpm check` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): add task comments`.

### Task 6: E-mails for new comments

**Files:**
- Modify: `notification-kinds.ts`, `notification-relevance.ts`, `task-notifications.ts`, `comments.service.ts`, `packages/shared/src/i18n/messages/*/notification.ts`
- Test: `apps/api/test/task-notifications.test.ts`, `notification-mails.test.ts`

**Interfaces (Produces):** kind `task.commented` with data `{ name, taskId }`; subject "Neuer Kommentar: {name}", text "Zur Aufgabe „{name}“ gibt es einen neuen Kommentar."; `notifyCommented(tx, { actorId, task, now }): Promise<string[]>`, sent with `dispatcher.sendNow` after the commit.

- [ ] **Step 1: Failing tests:** responsible (by person and by role), involved and people who commented before get one each, also with several reasons; the author none; someone without access or deactivated none; editing or deleting a comment none; the mail holds name and link, not the comment text; the delivery stays relevant when the task is done, and is dropped when the task is deleted, the project archived or the recipient's access removed.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**; relevance for this kind checks existence, archive and access only.
- [ ] **Step 4: Run** API tests — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): notify about new comments`.

### Task 7: Comments in the web app

**Files:**
- Create: `apps/web/src/app/tasks/task-comments.{ts,html,css,stories.ts,spec.ts}`, `comment-drafts.ts` + spec
- Modify: `task-panel.{ts,html}`, `tasks-api.ts`, `task-list`, `task-board`, `my-tasks-page` templates and styles, `task` i18n catalogs

**Interfaces:**
- Consumes: `Comment`, the three routes, editor and view
- Produces: `TasksApi.addComment(taskId, body)`, `updateComment(id, body)`, `deleteComment(id)`, each `Promise<ApiResult>`-like as its siblings; `CommentDrafts` (root service, per account and task: `get`, `set`, `clear`, `any()`)

- [ ] **Step 1: Failing specs:** comments sit between sub-tasks and history under "Kommentare", oldest first, with name, date and "bearbeitet"; an anonymized author shows as deleted person; no write box at `read` or in an archived project; "Bearbeiten" and "Löschen" only on own comments, "Löschen" on all with `manage`; delete asks in a dialog; "Senden" is inactive without text; after success the box is empty; a refusal keeps the text and says why; a reload of the task keeps a half-written comment and an open edit; a draft is there again after closing and reopening the task; leaving the page asks first while any draft exists; history says "{actor} hat einen Kommentar von {author} gelöscht."; focus after delete goes to the comment heading, after edit to the comment's "Bearbeiten".
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** Sends go through `TaskSaves`. Rows, cards and "Meine Aufgaben" show an icon with the number and the accessible text "{count, plural, one {# Kommentar} other {# Kommentare}}", nothing at zero.
- [ ] **Step 4: Run** web tests and stories — Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): comment on tasks`.

### Task 8: Help, end to end, changeset

**Files:**
- Modify: `packages/shared/src/help/registry.ts`, help i18n catalogs (new guide `projects-comments`; description step of `projects-tasks`; `settings-notifications` names the new e-mail), `e2e/tests/projects.spec.ts`, `a11y.spec.ts`, `e2e/screenshots/`
- Create: `.changeset/*.md` (`@wegweiser/web`, `@wegweiser/api`: minor)

- [ ] **Step 1: Add** the guide (writing, formatting with the keyboard shortcuts, editing, deleting, who gets an e-mail).
- [ ] **Step 2: e2e:** one person writes a formatted comment using only the keyboard, a second sees it, edits are marked, the author deletes it; axe finds nothing in the panel with editor and comments, at desktop and 375 px width.
- [ ] **Step 3: Update screenshots** with `screenshots:update` and check the changed images.
- [ ] **Step 4: Run** `COMPOSE_PROJECT_NAME=wegweiser-e2e pnpm run ci`, then `docker compose -p wegweiser-e2e down -v` — Expected: PASS.
- [ ] **Step 5: Commit** `docs: add help for comments`.
