# Security rules

Read this before you touch headers, cookies, sign-in, sessions, roles, rights, uploads or a new route. All rules here are binding. The reasoning is in section 13 of the design; the user, role and rights model is in the plan of stage 1b (`docs/superpowers/plans/2026-12-16-stage-1b-sign-in-and-roles.md`).

## Headers and requests

- `SECURITY_HEADERS` in `apps/api/src/security-headers.ts` is the one source of every header that does not depend on the request. The app sends it (Docker image and Vercel Function), and the routes of `apps/api/scripts/build-vercel-output.ts` send it with the static files. A new header goes into the constant and into its pin test (`apps/api/test/security-headers.test.ts`, and the literals in `e2e/tests/security-headers.spec.ts`), never into `configure-app.ts` or the build script alone. Every value has a pin test.
- `Strict-Transport-Security` has no `includeSubDomains` and no `preload`: the public site `weg-ths.de` comes later.
- API answers are never cacheable: `API_RESPONSE_HEADERS` (`Cache-Control: no-store`) covers every response below `/api`, errors included, in the app and in the CDN routes.
- The Content Security Policy (`apps/api/src/security/content-security-policy.ts`) is part of `SECURITY_HEADERS` and changes only there. It allows only the app's own origin, Trusted Types and one foreign address: `connect-src` names `https://vercel.com/api/blob/`, where the browser uploads attachments. Only that path, never all of `vercel.com`. No inline scripts (`index.html` loads `boot-theme.js`), no `innerHTML` or other string sinks for scripts, and no new third-party host without Alex's decision. The dev server (`apps/web/angular.json`) repeats the policy as a report-only header; `security-headers.test.ts` compares the two.
- No CORS and no wildcard origins: the app never calls `enableCors`. The origin guard refuses writes from other sites on every Nest route, `@Public()` ones included; Better Auth checks the origin of its own routes.
- Every route validates its input with a schema from `packages/shared`.
- Rate limits are stored in the database (memory does not reach across serverless instances) and key on the client address. Better Auth reads that address itself from `X-Forwarded-For` (Express sets no `trust proxy`, and the app sets no trusted proxies) and trusts only a header with a single address: a missing header or a comma chain gives no address, and all such requests share one bucket per route. Vercel overwrites the header with the client's address. A reverse proxy in front of the Docker image must set it to the single client address (overwrite, never append); a directly exposed container would let a client choose its own address.

## Sign-in and sessions

- **Deny by default:** the global `SessionGuard` lets a request reach a Nest route only with the session of an active person whose setup is complete. The only exceptions are `@Public()` (health, auth options) and `@AllowDuringSetup()` (`GET /api/me`, `PUT /api/me/locale`, creating the first password); each use carries a one-line comment that says why. `PUT /api/me/locale` changes only the signed-in person's own language, validated by `setLocaleRequestSchema` (400 `invalid_request` for an unknown language) and backed by the check constraint `users_locale_check`.
- A route that changes data has tests for "no session", "wrong role" and "wrong origin".
- **No self sign-up:** people are created only by `UsersService` (invitation) and by the first-admin command. `user.validateUserInfo` refuses every user that Better Auth would create, and the self-service routes (`/sign-up/email`, password reset by mail, changing name or address, deleting the account) are disabled.
- Better Auth's own routes (`/api/auth/*`) serve only a person's own sign-in methods. Its `admin` plugin is not used (it keeps roles in a column of its own), and there is no impersonation. The plugins `magicLink`, `emailOTP`, `oneTimeToken`, `haveIBeenPwned` (it calls an external service) and `openAPI` (it loads a script from a CDN) are not used either.
- **Mandatory second factor:** the setup is complete only with a passkey (user verification required), a password with a verified authenticator app, or a linked Google or Microsoft account. A password sign-in without a verified app is refused with the answer to a wrong password, so it does not tell that the password was right. A person cannot remove their last way to sign in (400 `LAST_SIGN_IN_METHOD`), and turning the app off removes the password too. The rules are in `apps/api/src/auth/sign-in-rules.ts`.
- **No trusted devices:** the second factor is asked at every sign-in. `trustDevice` is refused (400 `TRUST_DEVICE_DISABLED`), and the cookie of a trusted device is dropped from `/sign-in/email`.
- **No hidden second factor:** the app reads the authenticator app's secret only from `/two-factor/enable` and checks codes only with `/two-factor/verify-totp`. Better Auth's other two-factor routes (`/two-factor/get-totp-uri`, `/two-factor/generate-backup-codes`, `/two-factor/verify-backup-code`, `/two-factor/send-otp`, `/two-factor/verify-otp`) are disabled: they would hand out or accept a second factor that the security page never shows. So the backup codes that `/two-factor/enable` writes are never usable.
- **Fresh session for a new way in:** a new passkey, a first password and linking an account (`/link-social`) need a session younger than 24 hours (`freshAge`), so an old, possibly stolen session cannot add a lasting way in.
- **Sessions** last 30 days and are renewed daily; the guard passes the renewed cookie on to the browser. There is no cookie cache, so a deleted session ends at once. A deactivated person gets no session on any route (a database hook refuses it). Deactivating or resetting a person deletes their sessions and voids their open links.
- **SSO only by explicit linking:** Google and Microsoft never sign anyone up (`disableSignUp`) and never link an account by a matching e-mail address (`disableImplicitLinking`, no trusted providers: Microsoft does not verify its e-mail claim). An account is linked only from inside the person's own session, and linking never changes name or address (`updateUserInfoOnLink` stays off).
- **Provider tokens:** the app never uses them. Better Auth stores access and refresh tokens encrypted (`encryptOAuthTokens`), Microsoft is asked only for `openid profile email`, and `/get-access-token`, `/refresh-token` and `/account-info` are disabled. A failed SSO callback logs only the provider and Better Auth's error code: no address, no account id, no token, not the URL.
- **At least one admin:** every change of an existing person (roles, reset, deactivation, reactivation) takes one advisory lock and counts the active admins before and after, so no change, and no two changes at once, leave no active admin (409 `last_admin`). An admin cannot deactivate themselves (409 `self_deactivation`).

## Roles and rights

- Roles come only from the table `user_roles`.
- Rights are checked only through the functions of `packages/shared` (`resolveAccessLevel`, `hasLevel`, `hasAppPermission`). Code never compares role strings itself: no `roles.includes('admin')` outside `packages/shared`. A route that needs an app permission says so with `@RequireAppPermission()` (403 `forbidden`).
- Every route of a project, its sections and its tasks checks the person's level with `ProjectAccess.require` (`apps/api/src/projects/project-access.ts`): 404 `not_found` without any level, 403 `forbidden` below the needed one, 409 `project_archived` for a write (`write: true`) on an archived project. A change passes its transaction (`tx`) after locking the project row.
- Amounts (costs, reserve) are readable only with `amounts.read` (Beirat and HV), also for an admin without one of these roles. The API decides it, not the page: without the permission no answer about a task or about a project with its tasks holds an amount field, its value or its history (`taskFields`, `projectFields` and `amountHistory`, called in `apps/api/src/tasks/task-views.ts`; the first two share `readable`, the one place that leaves amounts out), and writing one answers 404, like a field that does not exist (`fieldFor` in `apps/api/src/fields/field-values.service.ts`). Whoever manages a project without the permission sees name and type of the field in its settings, but not in how many tasks it is filled in, and cannot delete it (403, `apps/api/src/fields/fields.service.ts`).
- Service providers (`/api/providers`) need `providers.manage` on every route, reads included: Beirat and HV hold it, an admin without one of these roles does not. Their contact details appear in no log, history, URL, error or notification.
- Without `providers.manage`, people learn only the names of companies: with a task that names one, also in the list of its project (`shownProviderSchema` in `packages/shared/src/fields.ts`: id, company, archived or not) and, with the level `write`, from `GET /api/projects/:id/provider-names`, to choose one. Both read through `names` and `activeNames` of `apps/api/src/db/providers-repository.ts`, which never select contact details. A new answer for people without the permission uses the same two.
- The maintenance (`/api/maintenance`) needs `maintenance.manage` on every route, reads and the files of executions and confirmed weeks included: only Beirat holds it, an admin or the HV without that role does not. Names of entries, participants and files and the text of notes appear in no log, URL or error; the history stores a file's id and shows its name only while the file exists. Its reminders go to active board members only and name the entry and the link, nothing else.
- `GET /api/projects/:id` gives everyone who may see the project its fields and the values of its tasks and sub-tasks (`listProjectTasks` in `apps/api/src/tasks/task-views.ts`). Columns, sorting and filters work on this answer in the browser, so they protect nothing: what a person must not know is left out in `readable`, before it is sent. A new kind of value with a right of its own is left out there too. The browser keeps only ids of fields for columns and sorting, and no filter.

## Secrets, tokens and links

- Secrets and tokens never appear in logs, error messages, URLs or the repository. Neither do invitation links: they sign a person in.
- `AUTH_SECRET` and the provider secrets are read only through `readConfig`; its errors name a variable, never its value.
- Invitation tokens are stored only as a SHA-256 hash. The link carries the token in the URL fragment (`/einladung#<token>`), so it never reaches a server log or a referrer header. Accepting needs a POST after a click, so a mail scanner that opens the link does not use it up.
- Errors from Better Auth and the database are logged without their message, which can hold a query and its parameters (`apps/api/src/common/error-log.ts`).
- The first-admin command never runs in a GitHub workflow: the logs of a public repository are public, and the command prints a link that signs in as an admin.

## History, jobs and mail

- **The history is append-only.** Code writes it only with `appendAudit`, in the transaction of the change. There is no path that changes or deletes an entry; a correction is a new entry. A new append-only table (costs, resolutions, approvals, reserve corrections) calls `wegweiser_make_append_only` in the migration that creates it.
- **Database TLS:** every connection to a remote database checks the certificate and host name. `config.ts` sets `sslmode=verify-full` on both connection URLs (`apps/api/src/db/connection-url.ts`), whatever they ask for. Only `localhost`, the loopback addresses, a Unix socket and the Compose service `db` stay as they are.
- **Two database roles:** the app connects only as `wegweiser_app` (`APP_DATABASE_URL`), the migrations as the owner (`DATABASE_URL`), with no fallback between them. At the start the app refuses a role that could change the history. Production code never runs `SET`, `SET ROLE`, `RESET` or session advisory locks (Neon's pooler does not support them).
- The history stores codes and ids, not names or addresses, so that anonymizing a person reaches the older entries too.
- **`/api/jobs/*`** answers only to `CRON_SECRET`, compared in constant time, and 404 when it is not set.
- **Mail logs** hold the HTTP status, never an address, a subject or content.
- **Amounts** in history entries and notifications are readable only with `amounts.read`, as everywhere. A changed amount of a task goes only into this history (`apps/api/src/fields/amount-changes.ts`), never into `task_events`, which everyone in the project reads.
- **Accepted:** the ids of the entries in the history of people are consecutive, so a gap can hint that other entries exist, such as changed amounts. It shows no values.
- **Retention:** a feature that stores data with a period adds its rule to `RETENTION_RULES` (`apps/api/src/retention/retention-rules.ts`) and to the table in [docs/operations.md](../operations.md#retention).

## Files

- **Download only through the API**, after the rights check, with `Content-Disposition: attachment` and `nosniff`. The Blob store is private; no answer holds the address of a stored file.
- **Allowed types and a maximum size** come from `packages/shared`. The API decides the type from the name and the declared type. A storage key is `attachments/<uuid>.<extension>`, never the file's name, and every storage refuses any other (`assertStorageKey`).
- **Upload addresses** are signed for one key, type, largest size and hour, and never replace a file. The disk storage also checks the person. An address of the Blob store does not: whoever holds it can use it, so it goes only to the person who announced the file, and never into a log.
- **A file counts only after its confirmation:** the Blob store accepts fewer bytes than announced, so `confirm` compares the stored size. Until then nobody sees or downloads the file.
- The upload sends no cookies and no headers of the app to the store, only those of the ticket.
- `BLOB_READ_WRITE_TOKEN` is a secret. `readConfig` refuses it together with `BLOB_STORE_ID`: the SDK would fall back to the token's store when the other sign-in fails.

## Later stages

- The iCal feed (stage 3) is a secret URL: a long random value, renewable.
