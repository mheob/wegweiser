# Stage 2b-2: Attachments and Retention Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Attach files to tasks and sub-tasks, download and delete them, and delete them automatically ten years after the task was completed.

**Architecture:** A `FileStorage` interface in the API with two adapters: a folder on disk (development, tests, Docker) and a private Vercel Blob store (production). The browser uploads with `XMLHttpRequest` straight to a short-lived upload address the API hands out, confirms the upload, and downloads only through the API. A database table is the truth; the daily job removes whatever in the storage no row points to.

**Tech Stack:** NestJS, Drizzle/Postgres, zod/mini in `packages/shared`, Angular (signals, zoneless), `@vercel/blob` (API only, 3.x), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-30-stage-2b-comments-and-attachments-design.md`, sections 6 and 8 to 10.

## Global Constraints

- Adding and deleting needs level `write`, downloading needs `read`. Archived projects are read-only; downloading still works. A person without access gets 404.
- Allowed types: PDF, JPEG, PNG, WebP, HEIC, Word, Excel, PowerPoint, OpenDocument, plain text, CSV. At most 25 MB (26,214,400 bytes) per file. The API decides the type from name and declared type.
- Downloads go only through the API after the rights check, streamed, with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`. No public or permanent file address. The file name is never part of a path or a storage key.
- A storage key is `attachments/<uuid>.<extension from the allow list>`.
- Retention: `ATTACHMENT_RETENTION_YEARS = 10`, counted from the task's completion; for a sub-task its own completion, or its parent's if it has none.
- History stores ids only; the file name is shown only while the file exists. Automatic deletion writes no history entry.
- Business logic uses no Vercel-specific API; only the Blob adapter imports `@vercel/blob`. The web app gets no new dependency.
- Only the CSP change the upload needs: the one Blob host in `connect-src`.
- Every new route is tested with no session, wrong level, no access, foreign `Origin` and invalid input.
- German is the source language ("du"); every component has a story; the initial bundle stays under the 600 kB warning (598.78 kB now). If it cannot, stop and ask.
- A change that reaches `main` before the Blob store exists must not break the app: without a configured storage, attachments are switched off with a clear message.

## Review Focus

- A file is chosen, and the panel is closed or the task switched during the upload: the upload finishes or the person is told; it never lands on another task.
- The connection drops between upload and confirmation: the list shows no half file, the person sees that it failed and can try again, and the daily job removes the rest.
- A name with umlauts, spaces, quotes, line breaks or 300 characters: stored, shown and offered for download correctly, never part of a header injection or a path.
- A declared size or type that does not match what arrives: refused, nothing stays.
- The daily job runs against a storage that holds files the database does not know (restore, wrong database): it must not empty the storage.

## Before Task 7 (owner)

Create a private Blob store in Frankfurt (`fra1`) for production, and a second private one for development, and put the development token in the local `.env` as `BLOB_READ_WRITE_TOKEN`. Tasks 1 to 6 need neither.

---

### Task 1: File types, limits and contracts in `packages/shared`

**Files:** Create `packages/shared/src/attachments.ts`; Modify `packages/shared/src/api.ts`, `index.ts`, `tasks.ts`; Test `packages/shared/test/attachments.test.ts` (next to the existing shared tests).

**Interfaces (Produces):**

```ts
const MAX_ATTACHMENT_BYTES = 26_214_400;
const MAX_ATTACHMENT_NAME = 200;
// null: not allowed. The declared type must belong to the extension; an empty one is accepted.
function attachmentType(name: string, declared: string): { extension: string; contentType: string } | null;
// Removes control characters and path separators, trims, keeps the extension when it shortens.
function cleanFileName(name: string): string;
// { name: string; type: string; size: int 1..MAX_ATTACHMENT_BYTES }
const createAttachmentSchema;
// { id: uuid; upload: { url: string; headers: Record<string,string> } }
const uploadTicketSchema;
// { id; name; size; createdAt; uploader: PersonRef }
const attachmentSchema;
```

`TaskSummary` gains `attachmentCount`, `TaskDetail` gains `attachments: Attachment[]` and `attachmentsEnabled: boolean`; `TASK_EVENT_KINDS` gains `attachmentAdded`, `attachmentRemoved` (history entry: `file: string | null`). `API_PATHS.attachments = '/api/attachments'`.

- [ ] Write failing tests: each allowed extension (upper case too); `setup.exe`, `a.svg`, `a.html`, `a.pdf.exe`, no extension are null; `a.pdf` declared `text/html` is null; `cleanFileName` for `../a.pdf`, `a\r\nb.pdf`, 300 characters, `   ` (empty result is refused by the schema).
- [ ] Run `pnpm exec vp test run packages/shared`; expect failures.
- [ ] Implement; keep the web app compiling (fixtures and history texts in all catalogs).
- [ ] `pnpm check && pnpm test`, commit `feat(shared): add attachment types and limits`.

### Task 2: Storage interface and disk adapter

**Files:** Create `apps/api/src/storage/{file-storage.ts,disk-storage.ts,storage.module.ts,uploads.controller.ts,upload-token.ts}`; Modify `config.ts`, `app.module.ts`, `body-limit.ts` handling for the upload route, `.env.example`, `compose.yaml`, `Dockerfile`; Test `apps/api/test/disk-storage.test.ts`, `uploads.test.ts`, `config.test.ts`.

**Interfaces (Produces):**

```ts
interface FileStorage {
  uploadTarget(file: { key: string; size: number; contentType: string; validUntil: Date; userId: string }): Promise<{ url: string; headers: Record<string, string> }>;
  stat(key: string): Promise<{ size: number } | null>;
  read(key: string): Promise<Readable | null>;
  remove(keys: readonly string[]): Promise<void>;            // missing keys are fine
  list(cursor?: string): Promise<{ files: { key: string; storedAt: Date }[]; cursor?: string }>;
}
const FILE_STORAGE: unique symbol; // provides FileStorage | null
```

Config: `FILE_STORAGE_DIR` (disk) or `BLOB_READ_WRITE_TOKEN` / `BLOB_STORE_ID` (Blob, task 7); both kinds set is a configuration error; none means `null`.

Disk uploads: `uploadTarget` answers `/api/uploads/<token>`; the token is a keyed hash (key derived from `AUTH_SECRET`) over key, size, user and expiry (1 hour). `PUT /api/uploads/:token` needs that user's session and the app's `Origin`, streams to a temporary file, refuses more or fewer bytes than signed (413 / 400) and an existing key (409), then renames. The route does not exist when the storage is not disk.

- [ ] Failing tests: round trip; a key with `..` or `/` outside the pattern throws; token expired, altered, or of another user is 403; one byte too many and one too few leave no file; no session 401; foreign `Origin` 403; every new variable in `config.test.ts`.
- [ ] Implement. Docker: `FILE_STORAGE_DIR=/app/files`, the folder owned by `node`, a named volume in `compose.yaml`.
- [ ] `pnpm check && pnpm test`, commit `feat(api): add file storage on disk`.

### Task 3: Attachment routes

**Files:** Create `apps/api/src/db/{attachment-tables.ts,attachments-repository.ts}`, `apps/api/src/tasks/{attachments.controller.ts,attachments.service.ts}`, migration `0014`; Modify `schema.ts`, `tasks.module.ts`, `task-views.ts`, `my-tasks.ts`, `tasks.service.ts` (delete); Test `apps/api/test/attachments.test.ts`.

**Interfaces:** Consumes `FILE_STORAGE`, the shared schemas. Produces:

- Table `task_attachments(id, task_id → tasks on delete cascade, uploader_id → users, name, content_type, size, storage_key unique, created_at, confirmed_at null)`.
- `POST /api/tasks/:id/attachments` (`write`) → `uploadTicketSchema`; creates the unconfirmed row.
- `POST /api/attachments/:id/confirm` (`write`, the uploader): `stat` must report exactly the declared size, else remove file and row and answer 400 `upload_failed`; sets `confirmed_at`, records `attachmentAdded`. A second confirm is 204 and records nothing.
- `GET /api/attachments/:id/file` (`read`, also archived): streams with `Content-Type`, `Content-Length`, `Content-Disposition: attachment; filename="…"; filename*=UTF-8''…`, `nosniff`. Unconfirmed or missing file is 404.
- `DELETE /api/attachments/:id` (`write`): removes the row, records `attachmentRemoved`, removes the file after the commit; a failure is logged, never answered.
- Without storage: create answers 503 `storage_off`, `attachmentsEnabled` is false.
- Locking as in `comments.service.ts`. Views, lists and counts show confirmed rows only. Deleting a task removes its files and those of its sub-tasks after the commit. Duplicating copies none.

- [ ] Failing tests: the matrix of Global Constraints per route; size mismatch; cascade on task delete removes files; duplicate has none; anonymized uploader has `name: null`; history after removal has `file: null` and `task_events.data` holds no name; header for `Gebühren "2026".pdf`.
- [ ] Implement; `pnpm --filter @wegweiser/api exec drizzle-kit generate` for the migration (additive only).
- [ ] `pnpm check && pnpm test`, commit `feat(api): add task attachments`.

### Task 4: Retention and cleanup

**Files:** Create `apps/api/src/db/attachment-retention.ts`; Modify `retention-rules.ts`, `retention.service.ts`, `retention.module.ts`, `docs/operations.md`; Test `apps/api/test/retention.test.ts`.

**Interfaces:** `RetentionContext` gains `storage: FileStorage | null`. Rules, both skipped without storage:

- `attachments`: deletes rows whose task's `coalesce(completed_at, parent.completed_at)` is older than ten years, then their files.
- `abandonedUploads`: deletes unconfirmed rows older than 24 hours.
- `orphanedFiles`: lists the storage and removes keys older than 24 hours that no row has. At most 100 per run. If the table is empty or more than half of the listed files (and more than 20) are unknown, it removes nothing and fails the job.

- [ ] Failing tests with a fixed clock: 10 years minus a day stays, plus a day goes; reopened task stays; never completed stays; sub-task with own, with parent's, with neither date; a failing `remove` is picked up by the next run; young orphan stays; the safety stop.
- [ ] Implement, commit `feat(api): delete attachments after ten years`.

### Task 5: Attachments in the web app

**Files:** Create `apps/web/src/app/tasks/{task-attachments.ts,.html,.css,.spec.ts,.stories.ts,attachment-uploads.ts,attachment-uploads.spec.ts,attachments-api.ts}`; Modify `task-panel.{ts,html}`, `task-name.*`, catalogs, `apps/web/proxy.conf.json` if needed.

**Interfaces:** `AttachmentUploads` (root service, per account and task): `add(taskId, files)`, `uploads(taskId): Signal<{ name; progress 0..1; state: 'sending' | 'failed'; problem? }[]>`, `cancel(id)`, `retry(id)`. It does ticket → XHR `PUT` → confirm, survives closing the panel, reports a failure after closing through `LostSaves`, and makes the browser ask before leaving while something is sending.

- Section below the description, before sub-tasks' history (order: fields, description, attachments, sub-tasks, comments, history).
- "Datei hinzufügen" button and drop zone (`write` only); list with name (download link), size, person, date; delete asks first.
- Type and size are checked before asking the API, with a message that names the file and the reason.
- Focus: after delete on the next file or the add button; after cancel on the add button.
- `attachmentCount` with a paper clip next to the comment count.

- [ ] Failing specs: the states above, two files at once, task switch during upload, account change, `read` level, archived, storage off.
- [ ] Implement; story per component in light and dark; `pnpm --filter @wegweiser/web test`, `run test:stories`, `pnpm build` (note the initial bundle).
- [ ] Commit `feat(web): attach files to tasks`.

### Task 6: Help, end-to-end tests, changeset

**Files:** `packages/shared/src/i18n/messages/*/help.ts`, `help/*`, `e2e/tests/attachments.spec.ts`, `a11y.spec.ts`, `.changeset/attach-files.md`.

- [ ] Guide "Dateien anhängen" (what is allowed, size, who may, ten years, "only copies belong here").
- [ ] e2e against the image with disk storage: upload, download equals the bytes, delete, refused type, keyboard only, axe, CSP without violations.
- [ ] `pnpm run ci`, commit `docs: add help for attachments`.

### Task 7: Vercel Blob adapter

Needs the development store (see above).

**Files:** Create `apps/api/src/storage/blob-storage.ts`, `apps/api/scripts/try-blob.ts`; Modify `storage.module.ts`, `scripts/build-vercel-output.ts`, `security/content-security-policy.ts`, `apps/web/angular.json` (report-only header), `pnpm-workspace.yaml`, `docs/operations.md`; Test `apps/api/test/blob-storage.test.ts`, `build-vercel-output.test.ts`, `security-headers.test.ts`.

- [ ] **Trial first**, with the development store: `issueSignedToken` (operation `put`, this pathname, `allowedContentTypes`, `maximumSizeInBytes`, `validUntil` 1 hour) and the SDK call that signs the URL; upload from a real browser page served on localhost with a plain XHR `PUT`. Record the host, needed headers, CORS behavior, what a too large or wrong file gets, and that an existing pathname is refused. The documentation leaves host and CORS open; if a plain `PUT` does not work, stop and report.
- [ ] Failing adapter tests with the SDK mocked: exact constraints of `uploadTarget`; `stat` maps `BlobNotFoundError` to null; `read` uses `access: 'private'` and `useCache: false`; `list` pages with the cursor and the prefix `attachments/`.
- [ ] Implement. `.vc-config.json` gains `supportsResponseStreaming: true`. `connect-src` gains exactly the host from the trial.
- [ ] Verify on a Vercel preview with the development store: upload and download a 25 MB file (function limits for streamed answers and duration).
- [ ] `docs/operations.md`: create the store, the variables (production only, never shared with another database), what the cleanup removes.
- [ ] `pnpm run ci`, commit `feat(api): store attachments in Vercel Blob`.

## Delivery

One pull request that closes #186. Tasks 1 to 6 work without Vercel. If the stores are not ready, open the pull request with tasks 1 to 6, keep #186 open and finish task 7 in a second one: production then shows attachments as switched off.
