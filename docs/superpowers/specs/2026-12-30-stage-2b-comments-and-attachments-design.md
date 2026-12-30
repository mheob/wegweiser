# Stage 2b: Comments and Attachments – Design

Status: 2026-12-30, approved by Alex. Written in a brainstorming with Alex for the stage 2b epic (#167). Points marked **(Alex)** are Alex's decisions; everything else is the builder's call and can be corrected when Alex reviews this document. The main design is `2026-12-01-wegweiser-design.md` (the spec); this document details its stage 2 and builds on `2026-12-28-stage-2a-projects-and-tasks-design.md`.

## 1. Intent

The board uses comments and attachments on its tasks in Asana all the time. Without them it cannot leave Asana. Comments also replace a messaging feature (spec §6). The app holds only copies and working material: whatever is binding stays with the property management or in the board's Google Drive **(Alex)**.

## 2. Goals, non-goals, anti-goals

**Goals**
- Comment on a task or sub-task with formatted text, roughly as in Asana **(Alex)**.
- The task description gets the same editor **(Alex)**.
- Attach files to a task or sub-task and download them again.
- People who take part in a task hear about new comments.
- Attachments are deleted automatically after their retention period.

**Non-goals (2b)**
- @-mentions and pictures on board cards: later, #178 **(Alex)**.
- Pictures inside the text, tables, emoji picker, highlighter.
- Preview of files in the app; versions of a file; folders; attachments on projects (appointments and minutes get theirs in stages 3 and 4).
- Comment or attachment import from Asana. Full-text search.

**Anti-goals**
- A comment or file is readable by someone who cannot see the project, also through a link, an e-mail or the storage itself.
- Text one person wrote can run code in another person's browser.
- Typed text or a chosen file is lost without the person being told.

## 3. Approaches

**Editor (how the text is written and stored).**
- *Tiptap, with our own toolbar, stored as a checked document structure.* Widely used and free (MIT), looks like the rest of the app, mentions can be added later. **Chosen (Alex).**
- *Quill.* Comes with a toolbar, but fits our design less well and is barely developed.
- *ngx-editor.* Made for Angular, but a small library that can lag behind our Angular version.

**Upload.** The hosting does not pass request bodies over 4.5 MB through a function, so the browser sends a file straight to the storage with a short-lived permission from the API. No second approach is worth having.

## 4. Text

- Formats: one heading level, bulleted and numbered list, bold, italic, struck-through text, link, quote, inline code, code block. Line breaks as typed. No underline, and no second or third heading level **(Alex)**.
- The toolbar shows these: normal text and heading in one menu, the rest as buttons, and "clear formatting" (in the selection, or in the whole field without one; links stay) **(Alex)**. It is always one row; buttons that do not fit move into a menu behind three dots **(Alex)**. Common keyboard shortcuts and typing shortcuts (such as `- ` for a list) work. Every button has a name, shows whether it is active, and is usable with the keyboard.
- Stored and sent as a structure (the editor's JSON), never as HTML. The API accepts only the known node and mark types, only `http`, `https` and `mailto` links, and limits length and nesting. The web app renders only what passed this check.
- Pasted text keeps the supported formats and drops the rest.
- Existing plain-text descriptions become documents with the same text and line breaks; web addresses stay links.
- The editor is loaded only when a task is opened. 2b-1 starts with a short trial of the editor under the app's Content Security Policy: if pasting needs the editor's own Trusted Types policy, that one named policy is allowed, nothing broader.

## 5. Comments

- Shown in the task panel below the fields, oldest first, with person and time; an edited one is marked.
- Writing needs the project level `comment` or higher. In an archived project comments are read-only.
- A person edits and deletes their own comments. Level `manage` may delete any comment. Deleting asks first; the comment disappears and the task's history records who deleted a comment of whom, without the text.
- Sending is an explicit button (and `Cmd`/`Ctrl`+`Enter`). Unsent text is not lost without a warning; a refused comment keeps its text.
- A comment of an anonymized person stays, without their name.
- List rows and board cards show how many comments and attachments a task has.

## 6. Attachments

- Adding needs level `write`; downloading needs `read`; deleting needs `write` (spec §6: whoever may edit may delete). Read-only in archived projects. The project rights alone decide, also for files that show amounts, such as quotes and invoices **(Alex)**.
- Choose or drop files in the task panel; each shows its progress and can be cancelled. The list shows name, size, person and date.
- Allowed: PDF, JPEG, PNG, WebP, HEIC, Word, Excel, PowerPoint, OpenDocument, plain text and CSV. At most 25 MB per file. The API decides the type from name and declared type and rejects the rest.
- Download only through the API after the rights check, streamed, with `Content-Disposition: attachment` and `nosniff`; no public or permanent file address. The file name is never used as a path.
- Storage behind our own interface: a private Vercel Blob store in Frankfurt in production; a folder on disk (a mounted volume) for local development, tests and the Docker image, so nothing depends on Vercel. An adapter for another storage service is added when the app moves.
- A file that was uploaded but never confirmed is removed by the daily job. Deleting an attachment or a task removes the files too; a failed removal is retried by the daily job.
- The history records who added and removed a file and when. It shows the file name only while the file exists, so that no name of a person stays behind in it.
- No virus scan. The type list and download-only delivery are the protection.

## 7. Notifications

- A new comment tells the responsible people, the involved people and everyone who commented on the task before, never its author, and only people who can still see the project. It follows the person's setting (immediate, digest, off) and names the task and link only, not the comment's text.
- Attachments and edited comments send nothing.

## 8. Retention

- Tasks and their comments are not deleted automatically.
- An attachment is deleted **ten years after its task was completed** (default, confirmed direction: only copies are stored here **(Alex)**). For a sub-task, its own completion counts, or its parent's if it was never ticked off. Reopening the task stops the clock; a task that is never completed keeps its files. One value in the retention rules, easy to change. This settles #50 for task attachments only.

## 9. Cross-cutting

- **Duplicating** a task copies the formatted description, not comments or attachments.
- **Security:** every route checks the project level on the server, validates input and checks `Origin`; tests cover no session, wrong level and no access. The Content Security Policy is widened only as far as the upload and the editor need.
- **Help:** guides for comments and attachments and for formatting; the settings guide names the new e-mail; the tour stays.
- **Texts, accessibility, tests:** as `docs/agents/i18n.md`, `ui.md` and `testing.md` require.

## 10. Keyboard

Keyboard operation across the whole app is its own topic with its own design **(Alex)**. 2b only makes its own new parts work well:

- Shortcuts as in Asana: `Cmd`/`Ctrl` with `B`, `I`, `K` (link); `Cmd`/`Ctrl`+`Alt`+`0` and `1` for text and heading; `Cmd`/`Ctrl`+`Shift`+`8`, `7`, `C` for lists and code block.
- The toolbar is one tab stop; arrow keys move within it.
- `Tab` indents inside a list and otherwise leaves the editor; `Escape` closes a popup first, then leaves the editor, and only then closes the task.
- `Cmd`/`Ctrl`+`Enter` sends a comment or saves an edit.
- Attaching, cancelling, downloading and deleting work without a mouse, and the focus stays in a sensible place after each.
- The shortcuts are listed where they are used and in the help.

Where the app-wide design sets other keys, it wins.

## 11. Delivery

Two plans, each with its own issue and pull request: **2b-1** editor and comments (nothing to set up), then **2b-2** attachments and retention. Before 2b-2 goes live, the owner creates the private Blob store in Frankfurt and sets its token.

## 12. Change to the spec

The spec shows amounts to Beirat and HV only. For attached files the project rights decide instead **(Alex)**: whoever must not see amounts gets no access to a project that holds quotes or invoices.

## 13. Left to the builder

Schema and migrations, API shape, Angular structure, the exact upload protocol behind the storage interface, how counts are loaded.
