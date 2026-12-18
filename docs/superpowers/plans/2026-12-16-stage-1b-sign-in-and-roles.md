# Stage 1b: Sign-in, Invitation and Roles – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Only people an admin invited can use WEGweiser. They sign in with a passkey, with e-mail, password and an authenticator app, or with a linked Google or Microsoft account. Admins invite people, assign roles, reset access and deactivate people. The role and rights model, the role-dependent address, a content security policy and the custom domain `beirat.weg-ths.de` are in place.

**Architecture:** Better Auth runs inside the NestJS API from plan 1a. It is mounted by hand at `/api/auth/*` before Nest's body parsers and uses its Drizzle adapter on the same Postgres. Roles and invitations live in our own tables. A global Nest guard turns every Better Auth session into a principal (user, roles, setup state) and denies by default; Better Auth's own routes only serve a person's own sign-in methods. The rules of the role and rights model are pure functions in `packages/shared`, used by the API and the web app. Better Auth enforces neither invitations, nor the mandatory second factor, nor SSO linking only from a session, so these three are our own code on Better Auth's plugin and hook API. The Angular app reaches Better Auth through its framework-agnostic client (passkeys, TOTP, SSO) behind one service, and the rest of the API through the typed client rule from plan 1a.

**Tech Stack:**
- Everything from plan 1a: Node 26, TypeScript `~6.0.x`, Angular 22, NestJS 12 (ESM, Express 5), Drizzle 0.45.x with `pg` and PGlite, Vitest 5 through Vite+, Storybook 11, Playwright.
- Better Auth (ESM only, versions checked on 2026-12-16):
  - `better-auth` 1.7.30, `@better-auth/passkey` 1.7.30 (SimpleWebAuthn 13) and `@better-auth/drizzle-adapter` 1.7.30. The three always share one version and one Renovate group.
  - The docs at better-auth.com are ahead of npm. Some options exist only on `main`, for example passkey `stepUp` and `registration.userVerification`. Write code against the types of the installed version, never against the docs.
  - Not used:
    - Better Auth's `admin` plugin: it keeps roles in a comma-separated `role` column next to our own table, and impersonation is not wanted.
    - The community package `@thallesp/nestjs-better-auth`. Its open issues: blocking database hooks stop blocking (#184), and renewed session cookies never reach the browser (#193).
    - The plugins `magicLink`, `emailOTP`, `oneTimeToken`, `haveIBeenPwned` (it calls an external service) and `openAPI` (it loads a script from a CDN).
- `helmet` 9 (9.0.0, released 2026-12-08). If plan 1a installed 8, this plan moves it to 9.
- `uqr` 0.1.3 (QR code as a data matrix, no dependencies) in the web app; `otpauth` 9.6.0 (TOTP codes) in tests only.
- Passkey flows in Playwright use Chromium's virtual WebAuthn authenticator through the Chrome DevTools Protocol.

**Spec:** `docs/superpowers/specs/2026-12-01-wegweiser-design.md`. Alex's decisions for this stage are in §2, §6 "Stufe 1" and §12.1–12.2 (updated on 2026-12-16 in the pull request that adds this plan), and on #47.

**Depends on:**
- Plan 1a (`2026-12-02-stage-1a-skeleton-and-testing.md`) is merged first. This plan changes these 1a files:
  - `apps/api/src/main.ts` and `apps/api/test/support/test-app.ts`: body parser off, Better Auth mounted
  - `apps/api/src/configure-app.ts`: the baseline headers, CSP, auth handler, body parsers
  - `apps/api/src/config.ts`: new variables
  - `apps/api/src/common/api-exception.filter.ts`: error codes
  - `apps/api/src/security-headers.ts` (`SECURITY_HEADERS`, the one source of the headers that the app and Vercel's CDN both send; the CDN gets them from the routes of `apps/api/scripts/build-vercel-output.ts`): the baseline headers (Task 0) and the CSP (Task 11)
  - `apps/web/src/index.html`: the boot script moves to a file
  - `apps/web/angular.json`: `inlineCritical: false`, dev-server headers
  - `apps/web/src/app/app.ts`, `app.routes.ts`, the shell and `nav-items.ts`: the shell becomes a layout route with role-based items
  - `compose.yaml`
  - `e2e/playwright.config.ts` and the 1a end-to-end tests that now need a signed-in person
- The branch `feat/9-stage-1a-skeleton` had no commits when this plan was written, so 1b relies on things 1a has not proven yet: migrations against PGlite in API tests, `createTestApp`, the Docker Compose stack for end-to-end tests, the Vercel delivery (function start, rewrite order) and the `@wegweiser/source` condition. Where 1a's merged code differs from the names in this plan, follow the merged code, adapt this plan's paths and say so in the pull request.
- Read `docs/agents/tooling.md`, `docs/agents/testing.md` and `docs/agents/ui.md` before the tasks that touch their areas. Task 0 creates `docs/agents/security.md`; Tasks 11 and 14 extend it.

**Place in stage 1:**
- **1a:** skeleton, design system and tests.
- **1b (this plan):** security baseline, sign-in, invitation, roles, CSP, custom domain.
- **1c:** history, notifications, scheduling and the EU mail provider. It builds on the section "User, role and rights model" below and plugs its mail provider into the mail port from Task 4.

## Prerequisites (Alex)

Tasks 1–12 run locally. These owner steps block the end of the plan; each is a sub-issue of the stage 1b epic (#10):

1. **Vercel variables (#76), before Task 14.** In the project `wegweiser`, set `AUTH_SECRET` (a new random value, `openssl rand -base64 32`, kept in the password manager) and `APP_ORIGIN=https://beirat.weg-ths.de` for Production. For Preview, set its own `AUTH_SECRET` and the same `APP_ORIGIN`: previews then start, but sign-in does not work there (see Task 14).
2. **Custom domain (#46), before the first real invitation.** A passkey belongs to the host it was created on. Passkeys made on `wegweiser.vercel.app` would not work on `beirat.weg-ths.de` later, so no real person is invited before the domain is live.
3. **Google OAuth client (#77), before Task 13 Step 6.**
4. **Microsoft Entra app (#78), before Task 13 Step 6.**
5. **First admin (#79), after the first deploy of 1b on the custom domain.** Alex runs the one-time command from Task 6 locally (Task 14 Step 6).

## Global Constraints

- All Global Constraints of plan 1a apply: language, tokens, components, accessibility, API contract, portability, public repository, dependencies, framework rules.
- **Address:** Every text shown after sign-in follows `formOfAddress(roles)`: "du" when the person has the role Beirat, otherwise "Sie". Texts shown before sign-in (sign-in page, invitation page, error pages) avoid the address, as in 1a. Mails know the recipient's roles and use the address.
- **Deny by default:** Every Nest route needs a signed-in person whose setup is complete. The only exceptions are routes marked `@Public()` (health, auth options) or `@AllowDuringSetup()` (`/api/me`, creating a password). Each exception gets a one-line comment that says why.
- **Mandatory second factor:** Setup is complete only with a passkey (user verification required), a password with a verified authenticator app (TOTP), or a linked Google or Microsoft account. A password sign-in without a verified authenticator app is refused.
- **No self sign-up:** People are created only by `UsersService` (invitation) and by the first-admin command. Better Auth's `user.validateUserInfo` refuses every user creation through Better Auth (`source.action === 'create-user'`).
- **SSO only by explicit linking:** A Google or Microsoft account is linked only from inside a session, never by a matching e-mail address. Set `disableImplicitLinking: true` and `disableSignUp: true`. Microsoft is never a trusted provider: its e-mail claim is not verified.
- **Secrets and tokens:**
  - `AUTH_SECRET` and the provider secrets are read only through `readConfig`.
  - Invitation tokens are stored only as a SHA-256 hash.
  - The link carries the token in the URL fragment (`/einladung#<token>`), so it never reaches a server log or a referrer header.
  - None of these values is ever logged or written into an error message.
  - The first-admin command never runs in a GitHub workflow, because the logs of a public repository are public.
- **Rights checks** go only through the functions of `packages/shared` (`resolveAccessLevel`, `hasLevel`, `hasAppPermission`). Code never compares role strings itself (no `roles.includes('admin')` outside `packages/shared`).
- **Amounts** (costs, reserve) are readable only with `amounts.read` (Beirat and HV), also for an Admin without one of these roles. It applies from stage 2 on, where amounts first appear.
- **Dates:** An expiry is always shown as a concrete date in Berlin time (`08.01.2027`), never as "in 7 days".
- **Error format:** Nest routes answer errors as `{ error: '<code>' }` (plan 1a). Routes under `/api/auth/*` answer in Better Auth's format `{ code, message }`; the web app reads them only through `AuthActions` (Task 7), which maps the codes in one place.
- **Portability:** Only `apps/api/src/db/` imports `@better-auth/drizzle-adapter`, as with Drizzle itself. Rate limits are stored in the database, because memory storage does not work across serverless instances.
- **Security headers:** `SECURITY_HEADERS` in `apps/api/src/security-headers.ts` is the one place for every header that does not depend on the request. The app sends it (Docker image and Vercel Function), and the routes of Vercel's build output send it with the static files. The CSP (`apps/api/src/security/content-security-policy.ts`) is part of it from Task 11. A new header goes into the constant and into its pin test, never into `configure-app.ts` or the build script alone. No inline scripts in `index.html`.
- **Security baseline:** Task 0 sets the rules that every route and every later stage follows. They are written down in `docs/agents/security.md`, and the design has them in section 13.
- **Example data:** Tests, stories and fixtures use invented people (Erika Beispiel, Max Muster, Paula Probe) with `@example.org` addresses.
- **Branch:** Everything is implemented on `feat/10-stage-1b-sign-in` and merged with one pull request, or several split along task boundaries.

## User, role and rights model

This section is the one place that states the model. Stage 1c (audit history) and stage 2 (projects) build on it.

**Roles** (`Role`, keys in code, labels in the UI):

| Key | Label |
|---|---|
| `board` | Beirat |
| `property_management` | Hausverwaltung |
| `owner` | Eigentümer |
| `resident` | Bewohner |
| `house_staff` | Hauspersonal |
| `admin` | Admin |

A person can have several roles. At the start, only Beirat, HV and Admin use the app.

**Access levels** (`AccessLevel`, decided by Alex on 2026-12-12, #47). Each level includes the ones below it: `read` (Lesen) < `comment` (Kommentieren) < `write` (Bearbeiten) < `delete` (Löschen) < `manage` (Verwalten).

**Default level per role in a new project** (`DEFAULT_PROJECT_LEVELS`):

| Role | Level |
|---|---|
| Beirat | `delete` |
| HV | `write` |
| Admin | `manage` |
| Eigentümer, Bewohner, Hauspersonal | none (Hauspersonal is granted per project) |

**Rules** (`resolveAccessLevel`):
- With several roles, the highest level applies.
- A per-person exception only raises the level, never lowers it.
- Content marked "without HV" (`visibility: 'board_only'`) is visible only to people with the role Beirat, whatever their other roles or exceptions. An Admin without the role Beirat does not see it.
- No grant means no access (`null`).

**App permissions** (`AppPermission`, independent of projects):

| Permission | Granted to |
|---|---|
| `users.manage` (invite, roles, reset, deactivate) | Admin |
| `projects.create` | Admin |
| `amounts.read` | Beirat, HV |

**Tables built in 1b.** All IDs are `uuid` and generated by Postgres. Better Auth's models are renamed to plural snake_case tables, and their properties keep Better Auth's field names.

| Table | Columns | Notes |
|---|---|---|
| `users` | `id`, `name`, `email`, `email_verified`, `image`, `two_factor_enabled`, `deactivated_at`, `created_at`, `updated_at` | `email` is unique and lowercase. `deactivated_at` null means active; it is our own column. |
| `user_roles` | `user_id`, `role`, `created_at` | Primary key (`user_id`, `role`). **The only source of roles.** |
| `invitations` | `id`, `user_id`, `purpose` (`invite` or `reset`), `token_hash` (unique), `created_by`, `created_at`, `expires_at`, `used_at`, `revoked_at` | `created_by` is null only for the first admin. `expires_at` is `created_at` + 7 days. |
| `sessions` | Better Auth's session model | |
| `accounts` | Better Auth's account model | `provider_id` `credential` holds the password hash; `google` and `microsoft` hold linked SSO accounts. |
| `verifications` | Better Auth's verification model | |
| `passkeys` | the passkey plugin's model | |
| `two_factors` | the twoFactor plugin's model | |
| `rate_limits` | Better Auth's rate-limit model | |

**Lifecycle of a person:**
- An admin invites the person: a `users` row, the roles and an `invite` invitation.
- The person accepts and gets a setup session, sets up a sign-in method, and the setup is complete.
- A reset clears all sign-in methods and sessions and creates a `reset` invitation.
- Deactivation sets `deactivated_at`, deletes the sessions and revokes open invitations.
- People are never deleted, so audit references to `users.id` stay valid. Removing personal data under the GDPR comes later, with the audit history.

**State shown to admins:**

| State | When |
|---|---|
| `deactivated` | `deactivated_at` is set |
| `setup_open` | setup is not complete |
| `active` | otherwise |

**Change points (for the audit history in 1c):** Every change of a person or their roles goes through `UsersService` (`apps/api/src/users/users.service.ts`): `invite`, `inviteFirstAdmin`, `setRoles`, `resetAccess`, `deactivate`, `reactivate`. Each runs in one transaction and receives the acting person's id. That is where 1c adds its audit entries. Sign-ins, passkeys and sessions are not in the audit scope of the spec.

**Stage 2 builds the per-project storage** (decided by Alex on 2026-12-16; not part of 1b):
- `projects` (`id`, `name`, …).
- `project_role_levels` (`project_id`, `role`, `level`), primary key (`project_id`, `role`).
- `project_person_levels` (`project_id`, `user_id`, `level`), primary key (`project_id`, `user_id`).
- A new project gets a copy of `DEFAULT_PROJECT_LEVELS`, so every project shows its own table without hidden inheritance.
- Changes go through one stage-2 service, where 1c's audit hook attaches as well.
- Content with the "without HV" flag (stage 4) stores `visibility`.

**Mail port:**
- `MailSender` (Task 4) with `send(mail: OutgoingMail)` and the flag `enabled`.
- 1b binds `DisabledMailSender`: no mail goes out, and the admin page shows the link to forward (decided by Alex on 2026-12-12).
- 1c binds its provider adapter to the same token.

## Review Focus

1. **Mail scanners and link previews.** Opening an invitation link must not use it up. Scanners such as Microsoft Safe Links open links before the person does. The token sits in the fragment, and accepting needs a POST after a click. Tests: Task 5 (`GET` on the accept path changes nothing) and Task 8 (no request before the click).
2. **Interrupted setup.** Someone sets a password but never verifies the authenticator app. The password alone must not sign them in, and the answer must look like a wrong password. While the setup session lasts, `/einrichten` lets them finish with the password they set; without it, an admin resets the access. Tests: Task 5 and Task 9 ("ResumeAfterPassword").
3. **Locking oneself or everyone out.** A person cannot remove their last sign-in method. An admin cannot remove the last admin role or deactivate themselves. Tests: Task 5 and Task 6.
4. **A deactivated or reset person with an open session.** Deactivating or resetting ends all of that person's sessions at once and voids their open links. An old session cookie is refused on the next request. Tests: Task 6 and Task 12.
5. **Long sessions.** People stay signed in for 30 days, and Better Auth renews the session cookie along the way. The guard must pass the renewed cookie on to the browser, or the session ends early. Test: Task 3.

---

### Task 0: Security baseline

Alex asked on 2026-12-16 to think about security from the start, including the headers on Vercel (design section 13). Plan 1a already sends three headers from one constant. This task completes the set and the other request-level rules before the sign-in code exists, so every later task is tested against them.

**Files:**
- Create: `docs/agents/security.md`, `apps/web/public/robots.txt`, `e2e/tests/security-headers.spec.ts`
- Modify:
  - `apps/api/src/security-headers.ts`, `apps/api/src/configure-app.ts`, `apps/api/scripts/build-vercel-output.ts`
  - `apps/api/test/security-headers.test.ts`, `apps/api/test/web-serving.test.ts`, `apps/api/test/build-vercel-output.test.ts`
  - `AGENTS.md`, `README.md` (the Docker section)

**Interfaces:**
- Consumes: `SECURITY_HEADERS`, `setSecurityHeaders`, `configureApp` and the build script (plan 1a). Where 1a's merged code differs from these names, follow the merged code and say so in the pull request.
- Produces:
  - `SECURITY_HEADERS` (1a pinned three entries) now holds these, and the pin test lists them all:
    - `Cross-Origin-Opener-Policy: same-origin`
    - `Cross-Origin-Resource-Policy: same-origin`
    - `Referrer-Policy: strict-origin-when-cross-origin`
    - `Strict-Transport-Security: max-age=63072000`. No `includeSubDomains` and no `preload`: the public site `weg-ths.de` comes later, and the preload list covers all subdomains. Browsers ignore the header over `http://localhost`, so the Docker stack is not affected.
    - `X-Content-Type-Options: nosniff`
    - `X-Frame-Options: DENY`
    - `X-Robots-Tag: noindex, nofollow`
  - helmet leaves out what the constant sets: `strictTransportSecurity`, `crossOriginOpenerPolicy` and `crossOriginResourcePolicy` join the three that 1a already switched off. helmet's own HSTS would add `includeSubDomains`, and its other defaults stay.
  - `API_RESPONSE_HEADERS`: `Cache-Control: no-store`, for every response below `/api`, errors included. The app sets it in a middleware before the routes. The build script adds a route with `continue: true` for `^/api(?:/.*)?$` between the route for `SECURITY_HEADERS` and the route to the function, so Vercel's CDN never stores an API answer either. Static files keep Vercel's default caching.
  - `apps/web/public/robots.txt`: `User-agent: *` and `Disallow: /`. Both delivery paths serve it as a file.
  - No CORS: the app never calls `enableCors`, and a test keeps it so.
  - `docs/agents/security.md`, binding rules for agents (Task 14 adds the sign-in rules):
    - one source for headers, and a pin test for every value
    - no inline scripts and no new third-party host without Alex's decision (from Task 11)
    - no CORS, no wildcard origins
    - every route validates its input with a schema from `packages/shared`
    - API answers are never cacheable
    - the client address of the rate limits: Better Auth reads it itself from `X-Forwarded-For` (Express sets no `trust proxy`) and trusts only a header with a single address; a missing header or a comma chain gives no address, and all such requests share one bucket. Vercel overwrites that header, and the Docker image is meant to run behind a reverse proxy that sets it to the single client address (overwrite, never append). The README says so, because a directly exposed container would let a client choose its own address for the rate limits.
    - secrets and tokens never in logs, error messages, URLs or the repository
    - files (stage 2): no public Blob URLs, download only through the API after the rights check, `Content-Disposition: attachment`, a list of allowed types and a maximum size
    - the iCal feed (stage 3) is a secret URL: long random value, renewable
    - a route that changes data needs a test for "no session", "wrong role" and "wrong origin" (from Task 3 on)
  - `AGENTS.md` gets one pointer line: "Read docs/agents/security.md when you touch headers, cookies, sign-in, sessions, roles, rights, uploads or a new route."

- [ ] **Step 1: Write the failing tests.**
  - `security-headers.test.ts`:
    - "pins the headers and their values": the seven entries above.
    - "sends exactly one HSTS value": `GET /api/health` has `strict-transport-security` equal to `max-age=63072000`, without `includeSubDomains`.
    - "never caches api answers": `GET /api/health` and the 404 of `GET /api/nope` have `cache-control: no-store`.
    - "sends no CORS headers": `GET /api/health` with `Origin: https://evil.example` has no `access-control-allow-origin`; `OPTIONS /api/health` with that origin and `Access-Control-Request-Method: GET` has none either.
    - "does not name the framework": no `x-powered-by`.
  - `web-serving.test.ts` (Docker path): `GET /` and a static file carry every `SECURITY_HEADERS` entry; `GET /robots.txt` is served and says `Disallow: /`.
  - `build-vercel-output.test.ts`: the first route has `src: '^/.*$'`, `continue: true` and the headers of `SECURITY_HEADERS`; a later `continue` route for `^/api(?:/.*)?$` sets `Cache-Control: no-store` and comes before the route that has the function as `dest`; the route to the function still matches `/api` and `/api/health` and not `/apix`.
  - `e2e/tests/security-headers.spec.ts` (`@smoke`, so the deploy runs it against the real domain): `/`, `/robots.txt`, `/api/health` and `/api/nope` each carry the header names and values of `SECURITY_HEADERS` (pinned literals in the spec, or imported if `e2e` can import the constant), each name exactly once; `/api/health` and `/api/nope` also have `cache-control: no-store`.
- [ ] **Step 2: Run the tests.** `pnpm --filter @wegweiser/api test`. Expected: FAIL.
- [ ] **Step 3: Implement** the constants, the helmet options, the no-store middleware, the build script route, `robots.txt` and the docs.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && vp check --deny-warnings && pnpm cspell && pnpm --filter @wegweiser/e2e run test:e2e`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): add the security baseline headers`

### Task 1: Roles, access levels and address in the shared package

**Files:**
- Create: `packages/shared/src/roles.ts`, `packages/shared/src/access.ts`, `packages/shared/src/address.ts`, `packages/shared/src/auth-api.ts`
- Modify: `packages/shared/src/api.ts` (paths, error codes), `packages/shared/src/index.ts`
- Test: `packages/shared/test/access.test.ts`, `packages/shared/test/address.test.ts`, `packages/shared/test/auth-api.test.ts`

**Interfaces:**
- Produces, all exported from `@wegweiser/shared`:
  - `ROLES = ['board', 'property_management', 'owner', 'resident', 'house_staff', 'admin'] as const`, `type Role`, `roleSchema` (`z.enum(ROLES)`), `ROLE_LABELS: Readonly<Record<Role, string>>` with the labels from the model section.
  - `ACCESS_LEVELS = ['read', 'comment', 'write', 'delete', 'manage'] as const` in ascending order, `type AccessLevel`, `ACCESS_LEVEL_LABELS` (`Lesen`, `Kommentieren`, `Bearbeiten`, `Löschen`, `Verwalten`).
  - `DEFAULT_PROJECT_LEVELS: Readonly<Record<Role, AccessLevel | null>>` from the model section.
  - `type Visibility = 'all' | 'board_only'`.
  - `resolveAccessLevel(input: { roles: readonly Role[]; roleLevels: Readonly<Partial<Record<Role, AccessLevel | null>>>; personLevel?: AccessLevel | null; visibility: Visibility }): AccessLevel | null`.
  - `hasLevel(actual: AccessLevel | null, needed: AccessLevel): boolean`.
  - `APP_PERMISSIONS = ['users.manage', 'projects.create', 'amounts.read'] as const`, `type AppPermission`, `hasAppPermission(roles: readonly Role[], permission: AppPermission): boolean`, `appPermissionsOf(roles: readonly Role[]): AppPermission[]`.
  - `type FormOfAddress = 'du' | 'Sie'`, `formOfAddress(roles: readonly Role[]): FormOfAddress`.
  - `SSO_PROVIDERS = ['google', 'microsoft'] as const`, `type SsoProvider`.
  - `type SignInMethods = { passkeys: number; password: boolean; totp: boolean; sso: SsoProvider[] }`, `isSetupComplete(methods: SignInMethods): boolean`: a passkey, or password and TOTP, or at least one SSO account.
  - Schemas in `auth-api.ts`, each with its inferred type:
    - `meResponseSchema`: `{ id: uuid; name: string; email: string; roles: Role[]; formOfAddress: FormOfAddress; setupComplete: boolean; methods: SignInMethods; permissions: AppPermission[] }`
    - `authOptionsResponseSchema`: `{ sso: SsoProvider[] }`
    - `inviteRequestSchema`: `{ name: string (trimmed, 1–100); email: string (e-mail, trimmed, lowercased); roles: Role[] (at least one, no duplicates) }`
    - `setRolesRequestSchema`: `{ roles: Role[] }`, with the same rules
    - `personSchema`: `{ id; name; email; roles; state: 'active' | 'setup_open' | 'deactivated'; invitationExpiresAt: string | null (ISO) }`, and `personListResponseSchema = { people: Person[] }`
    - `invitationLinkResponseSchema`: `{ link: string (URL); expiresAt: string (ISO); mailSent: boolean }`
    - `acceptInvitationRequestSchema`: `{ token: string }` matching `^[A-Za-z0-9_-]{43}$`
    - `createPasswordRequestSchema`: `{ password: string (12–128 characters) }`
    - `userIdParamSchema`: `{ id: uuid }`
  - `API_PATHS` gains these entries; the existing test "keeps all api paths under /api" covers them:
    - `me: '/api/me'`
    - `authOptions: '/api/auth-options'`
    - `users: '/api/users'`
    - `accountPassword: '/api/account/password'`
    - `acceptInvitation: '/api/auth/invitation/accept'`
  - `API_ERROR_CODES` (const array) and `type ApiErrorCode`: the four codes from 1a plus `unauthenticated`, `setup_required`, `forbidden`, `email_taken`, `last_admin`, `self_deactivation`, `password_exists`.

- [ ] **Step 1: Write the failing tests.**
  - `access.test.ts`:
    - "gives each role its default level": for each role, `resolveAccessLevel({ roles: [role], roleLevels: DEFAULT_PROJECT_LEVELS, visibility: 'all' })` equals `DEFAULT_PROJECT_LEVELS[role]`.
    - "takes the highest level of several roles": `['property_management', 'board']` gives `'delete'`.
    - "lets a person exception raise the level": `['property_management']` with `personLevel: 'delete'` gives `'delete'`.
    - "never lowers the level by a person exception": `['board']` with `personLevel: 'read'` gives `'delete'`.
    - "gives no access without a grant": `['owner']` gives `null`; `[]` gives `null`.
    - "shows board-only content to the board only":
      - `['admin']` with `visibility: 'board_only'` gives `null`
      - `['admin', 'board']` gives `'manage'`
      - `['property_management']` with `personLevel: 'manage'` gives `null`
    - "compares levels": `hasLevel('write', 'comment')` is `true`, `hasLevel('comment', 'write')` is `false`, `hasLevel(null, 'read')` is `false`.
    - "grants app permissions by role":
      - `hasAppPermission(['admin'], 'users.manage')` is `true`
      - `hasAppPermission(['board'], 'users.manage')` is `false`
      - `hasAppPermission(['board'], 'amounts.read')` and `(['property_management'], 'amounts.read')` are `true`
      - `hasAppPermission(['admin'], 'amounts.read')` and `(['owner'], 'amounts.read')` are `false`
    - "decides when setup is complete": `isSetupComplete` is `true` for `{ passkeys: 1, password: false, totp: false, sso: [] }`, for password plus TOTP and for `sso: ['google']`, and `false` for a password alone and for nothing.
  - `address.test.ts`: `formOfAddress(['board'])` and `(['admin', 'board'])` give `'du'`; `(['property_management'])`, `(['admin'])` and `([])` give `'Sie'`.
  - `auth-api.test.ts`:
    - "normalizes an invitation": `{ name: ' Erika Beispiel ', email: ' Erika@Example.org ', roles: ['board'] }` parses to `{ name: 'Erika Beispiel', email: 'erika@example.org', roles: ['board'] }`.
    - "rejects an invitation without roles, with an unknown role or with a duplicate role".
    - "rejects a malformed invitation token": 42 characters, and a token containing `+`.
    - "rejects a password shorter than 12 characters".
- [ ] **Step 2: Run the tests.** `pnpm --filter @wegweiser/shared test`. Expected: FAIL, because the modules do not exist.
- [ ] **Step 3: Implement** the four modules and the additions to `api.ts`. `resolveAccessLevel` returns `null` for `board_only` content when `roles` lacks `board`. Otherwise it takes the highest of `roleLevels[role]` over all roles and `personLevel`, compared by index in `ACCESS_LEVELS`.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/shared test && vp check --deny-warnings && pnpm cspell`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(shared): add roles, access levels and address`

### Task 2: Better Auth in the API

**Files:**
- Modify:
  - `pnpm-workspace.yaml` (catalog: `better-auth`, `@better-auth/passkey`, `@better-auth/drizzle-adapter`, `otpauth`; `helmet` to 9)
  - `.github/renovate.json` (group "better-auth" for `better-auth` and `@better-auth/*`)
  - `apps/api/package.json`
  - `apps/api/src/config.ts`, `.env.example`, `apps/api/src/db/schema.ts`
  - `apps/api/src/main.ts`, `apps/api/src/configure-app.ts`, `apps/api/src/app.module.ts`, `apps/api/test/support/test-app.ts`
- Create:
  - `apps/api/src/db/auth-tables.ts`, `apps/api/src/db/user-tables.ts`, `apps/api/src/db/auth-adapter.ts`
  - `apps/api/src/auth/auth.ts`, `apps/api/src/auth/auth.module.ts`
  - the generated migration in `apps/api/drizzle/`
  - `apps/api/test/support/users.ts`, `apps/api/test/support/probe.controller.ts` (moved out of `errors.test.ts`)
- Test: `apps/api/test/config.test.ts` (extended), `apps/api/test/auth-core.test.ts`

**Interfaces:**
- Consumes: `readConfig`, `AppConfig`, `APP_CONFIG`, `Db`, `DB`, `configureApp`, `createTestApp`, `MIGRATIONS_FOLDER` (plan 1a); `ROLES` (Task 1).
- Produces:
  - `AppConfig` gains:
    - `appOrigin: string` from `APP_ORIGIN` (required): an `https://` origin, or `http://localhost` with a port, without path or trailing slash
    - `authSecret: string` from `AUTH_SECRET` (required, at least 32 characters)
    - `sso: { google?: { clientId: string; clientSecret: string }; microsoft?: { clientId: string; clientSecret: string } }` from `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET`; each pair is all or nothing
  - Errors keep the 1a format `Invalid configuration: <NAMES>` and never contain a value.
  - The tables from the model section, defined with explicit snake_case column names:
    - `auth-tables.ts`: `users`, `sessions`, `accounts`, `verifications`, `passkeys`, `twoFactors`, `rateLimits`, with Better Auth's field names as property names. `users` also has `deactivatedAt`.
    - `user-tables.ts`: `userRoles`, `invitations`.
    - `schema.ts` re-exports both.
  - `createAuthDatabase(db: Db)` in `db/auth-adapter.ts`: returns `drizzleAdapter(db, { provider: 'pg', schema, usePlural: true, transaction: true })`.
  - `type AuthDeps = { db: Db; config: AppConfig; testUtils?: boolean }`.
  - `buildAuthOptions(deps: AuthDeps)` in `auth/auth.ts`: returns the options object, so tests can check the security-relevant options directly.
  - `createAuth(deps: AuthDeps)` = `betterAuth(buildAuthOptions(deps))`, `type Auth = ReturnType<typeof createAuth>`.
  - `AUTH` injection token and `AUTH_TEST_UTILS` (boolean, default `false`). `AuthModule` (global) provides `AUTH` from `DB`, `APP_CONFIG` and `AUTH_TEST_UTILS`.
  - Options set in this task:
    - `appName: 'WEGweiser'`, `baseURL: config.appOrigin`, `basePath: '/api/auth'`, `secret: config.authSecret`, `trustedOrigins: [config.appOrigin]`
    - `database: createAuthDatabase(db)`, `advanced: { database: { generateId: 'uuid' }, cookiePrefix: 'wg', useSecureCookies: config.appOrigin.startsWith('https://'), defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' } }`. With an `https` origin Better Auth also prefixes the cookie names with `__Secure-`, so in production the session cookie is `__Secure-wg.session_token`; the tests run on `http://localhost` and see `wg.session_token`.
    - `emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12, maxPasswordLength: 128, revokeSessionsOnPasswordReset: true }`, without `sendResetPassword`: there is no self-service reset
    - `user: { additionalFields: { deactivatedAt: { type: 'date', required: false, input: false } }, validateUserInfo }`, where `validateUserInfo` returns `{ error: 'invitation_required' }` when `source.action` is `'create-user'` and nothing otherwise. In 1.7.30 it also runs with `'link-account'` and `'sign-in'` for SSO accounts, which Task 13 needs to pass.
    - `session: { expiresIn: 2_592_000, updateAge: 86_400, freshAge: 86_400 }` (30 days, renewed daily; changes to passkeys need a sign-in within 24 hours), no `cookieCache`, so a revoked session ends at once
    - `rateLimit: { enabled: true, storage: 'database' }`
    - `disabledPaths: ['/sign-up/email', '/request-password-reset', '/change-email', '/delete-user', '/update-user', '/send-verification-email']`
    - `plugins`:
      - `passkey({ rpID: new URL(config.appOrigin).hostname, rpName: 'WEGweiser', origin: config.appOrigin, authenticatorSelection: { residentKey: 'required', userVerification: 'required' } })`
      - `twoFactor({ issuer: 'WEGweiser', totpOptions: { digits: 6, period: 30 } })`
      - Better Auth's `testUtils()` only when `testUtils` is `true`
  - Mounting:
    - `main.ts` creates the app with `NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false })`.
    - `configureApp(app: NestExpressApplication)` registers, in this order: helmet, then `app.getHttpAdapter().getInstance().all('/api/auth/*splat', toNodeHandler(auth))` (from `better-auth/node`, with `auth = app.get(AUTH)`), then `app.useBodyParser('json', { limit: '100kb' })` and `app.useBodyParser('urlencoded', { extended: false, limit: '100kb' })`. Nest's routes follow at `init()`.
  - `createTestApp` creates the app with `{ bodyParser: false }`. Its default config gains `appOrigin: 'http://localhost:3000'`, a fixed 40-character `authSecret` and `sso: {}`, and it overrides `AUTH_TEST_UTILS` with `true`.
  - Test helpers in `test/support/users.ts` (they may import Drizzle, as plan 1a allows for `test/support/`):
    - `createUser(app, options?: { name?: string; email?: string; roles?: Role[]; methods?: ('passkey' | 'password' | 'totp' | 'google')[]; deactivated?: boolean }): Promise<{ id: string; email: string; password?: string }>`. It inserts the rows directly; a password is hashed with `(await auth.$context).password.hash`, and `totp` stores a `two_factors` row and sets `two_factor_enabled`.
    - `signInAs(app, userId): Promise<string>`: returns the `Cookie` header, using `testUtils`' `login`.
    - `authPost(app, path)`: a supertest POST with `Origin: http://localhost:3000`, which Better Auth requires on POST requests.
  - `.env.example` adds `APP_ORIGIN=http://localhost:4200` (the origin the browser sees behind `ng serve`), `AUTH_SECRET=` with the comment `openssl rand -base64 32`, and the four provider variables commented out.

- [ ] **Step 1: Prove Better Auth against PGlite before writing the schema by hand.**
  - Install the packages (all `"catalog:"`, the three Better Auth packages at exactly the same version) and add the Renovate group.
  - Generate a starting schema with `pnpm dlx auth@1.7.30 generate --adapter drizzle --dialect postgresql --output <temp file>` for the plugins above, and compare it with the tables in the model section.
  - If Better Auth cannot run against a migrated PGlite database at all (Step 5 fails for a reason outside our code), **stop and ask Alex**.
- [ ] **Step 2: Write the failing tests.**
  - `config.test.ts` gains:
    - "requires the app origin and the auth secret": `readConfig` without them throws a message containing `APP_ORIGIN` and `AUTH_SECRET`.
    - "refuses a short secret without printing it": `AUTH_SECRET: 'kurz-und-geheim'` throws, and the message contains `AUTH_SECRET` but not `kurz-und-geheim`.
    - "refuses an origin with a path": `APP_ORIGIN: 'https://beirat.example.org/app'` throws.
    - "needs both values of a provider": only `GOOGLE_CLIENT_ID` throws a message containing both names. Both values give `sso.google`.
  - `auth-core.test.ts`:
    - "answers under /api/auth": `GET /api/auth/ok` gives 200 `{ ok: true }`.
    - "refuses self sign-up": `POST /api/auth/sign-up/email` gives 404.
    - "keeps the other disabled paths closed": each entry of `disabledPaths` gives 404.
    - "refuses a wrong password": for a user with a password, `POST /api/auth/sign-in/email` with a wrong password gives 401.
    - "issues a session for the right password": 200 with a `set-cookie` header containing `wg.session_token`. Task 5 changes this test.
    - "stores ids as uuid": the created user's `id` matches the uuid pattern.
    - "keeps JSON bodies working for Nest routes": 1a's test-only `ProbeController` moves from `errors.test.ts` to `test/support/probe.controller.ts`; registered here, `POST /api/probe/echo` with `{ name: 'Beispiel' }` gives 201 with the same body.
    - "sets safe cookie attributes": `buildAuthOptions` for `https://beirat.example.org` has `advanced.useSecureCookies: true`, `httpOnly: true` and `sameSite: 'lax'`; for `http://localhost:3000` it has `useSecureCookies: false`.
    - "refuses a large body": `POST /api/probe/echo` with a 200 kB JSON body gives 413.
    - "limits repeated password attempts": four wrong attempts within 10 seconds from `X-Forwarded-For: 203.0.113.7`; the fourth gives 429.
    - "never lets Better Auth create a user": `buildAuthOptions(...).user.validateUserInfo` returns an `error` for `action: 'create-user'` with the methods `email-password` and `oauth`, and `undefined` for `action: 'link-account'` and `action: 'sign-in'`.
- [ ] **Step 3: Run the tests.** `pnpm --filter @wegweiser/api test`. Expected: FAIL.
- [ ] **Step 4: Implement** the configuration, the tables, the migration (`pnpm --filter @wegweiser/api run db:generate --name=auth`), the adapter, `auth.ts`, `AuthModule` and the mounting.
- [ ] **Step 5: Run the checks.** `pnpm --filter @wegweiser/api test && vp check --deny-warnings && pnpm check:catalog && pnpm why better-auth`. Expected: PASS, and one `better-auth` version.
- [ ] **Step 6: Commit.** `feat(api): add better auth with drizzle`

### Task 3: Session guard, principal and `/api/me`

**Files:**
- Create:
  - `apps/api/src/db/sign-in-methods.ts`
  - `apps/api/src/auth/principal.ts`, `apps/api/src/auth/origin.guard.ts`, `apps/api/src/auth/session.guard.ts`, `apps/api/src/auth/decorators.ts`
  - `apps/api/src/auth/me.controller.ts`, `apps/api/src/auth/auth-options.controller.ts`
  - `apps/api/src/common/api-error.ts`
- Modify: `apps/api/src/common/api-exception.filter.ts`, `apps/api/src/health/health.controller.ts`, `apps/api/src/auth/auth.module.ts`
- Test: `apps/api/test/origin-guard.test.ts` (the three origin tests below), `apps/api/test/session-guard.test.ts`, `apps/api/test/me.test.ts`

**Interfaces:**
- Consumes: `AUTH`, `DB`, `APP_CONFIG` (Task 2); `Role`, `SignInMethods`, `isSetupComplete`, `appPermissionsOf`, `formOfAddress`, `meResponseSchema`, `authOptionsResponseSchema`, `ApiErrorCode` (Task 1).
- Produces:
  - Queries in `db/sign-in-methods.ts`:
    - `loadPrincipalData(db: Db, userId: string): Promise<{ name: string; email: string; roles: Role[]; methods: SignInMethods; deactivated: boolean } | null>`
    - `findUserIdByEmail(db: Db, email: string): Promise<string | null>`
  - `type Principal = { userId: string; roles: Role[]; setupComplete: boolean }`.
  - Decorators: `@Public()`, `@AllowDuringSetup()`, `@RequireAppPermission(permission: AppPermission)`, and the parameter decorator `@CurrentPrincipal()`.
  - `ApiCodeException(status: HttpStatus, code: ApiErrorCode)` in `common/api-error.ts`. The filter answers `{ error: code }` for it. A plain 401 becomes `unauthenticated`, a plain 403 `forbidden`; everything else stays as in 1a.
  - `OriginGuard`, registered as `APP_GUARD` before the `SessionGuard`, so `@Public()` routes are covered as well. A request other than GET, HEAD or OPTIONS gets 403 `forbidden` unless:
    - its `Origin` header equals `appOrigin`, or
    - it has no `Origin` and `Sec-Fetch-Site` is `same-origin` or `none`.

    A write without either header is refused too: cookies only come from a browser, and a browser sends one of them. Routes under `/api/auth/*` are Better Auth's and check the origin themselves.
  - `SessionGuard`, registered as `APP_GUARD` after it. It skips `@Public()` routes. For all others:
    1. It calls `auth.api.getSession({ headers: fromNodeHeaders(req.headers), returnHeaders: true })` and copies every `set-cookie` of the result onto the response.
    2. No session, or a deactivated person, gets 401 `unauthenticated`.
    3. Open setup without `@AllowDuringSetup()` gets 403 `setup_required`.
    4. A missing app permission gets 403 `forbidden`.
    5. Otherwise it sets `req.principal`.
  - Test helper `writeRequest(app, method, path)` in `test/support/users.ts`: a supertest request with `Origin: http://localhost:3000`. From this task on, every test that writes through a Nest route uses it (this includes `POST /api/probe/echo` from Task 2 and 1a's error tests, which now need the header).
  - `GET /api/me` (`@AllowDuringSetup()`) answers `MeResponse`.
  - `GET /api/auth-options` (`@Public()`) answers `{ sso }` with the providers configured in `AppConfig.sso`, in the order of `SSO_PROVIDERS`.
  - `GET /api/health` gets `@Public()`.

- [ ] **Step 1: Write the failing tests.**
  - `session-guard.test.ts` registers a test-only `GuardProbeController` with `GET open` (`@Public()`), `GET closed`, `GET setup` (`@AllowDuringSetup()`), `GET admin` (`@RequireAppPermission('users.manage')`) and `POST closed`:
    - "lets public routes through": `GET /api/guard-probe/open` without a cookie gives 200; `GET /api/health` gives 200.
    - "answers 401 without a session": `closed` gives 401 `{ error: 'unauthenticated' }`.
    - "answers 403 while setup is open": a user without methods gets 403 `{ error: 'setup_required' }` on `closed` and 200 on `setup`.
    - "lets a set-up person through": methods `['passkey']` gives 200 on `closed`.
    - "checks app permissions": a Beirat person gets 403 `{ error: 'forbidden' }` on `admin`; an Admin with a passkey gets 200.
    - "refuses a deactivated person's session": after `deactivated_at` is set, `closed` gives 401.
    - "refuses a cross-site write": `POST closed` with `Origin: https://evil.example` gives 403; with the app origin, 201.
    - "decides by Sec-Fetch-Site without an origin": `POST closed` without `Origin` and with `Sec-Fetch-Site: cross-site` gives 403, with `same-origin` gives 201, and with neither header gives 403.
    - "covers public routes": a test-only `POST public` (`@Public()`) with `Origin: https://evil.example` gives 403.
    - "passes renewed session cookies on": the person's session gets `expires_at` set to 28 days from now in the database, as if it had been issued two days ago (Better Auth renews by `expires_at`, not `updated_at`), and `closed` answers with a `set-cookie` header containing `wg.session_token`.
  - `me.test.ts`:
    - "describes the signed-in person": Beirat with a passkey gives `meResponseSchema.parse(body)` with `roles: ['board']`, `formOfAddress: 'du'`, `setupComplete: true`, `methods.passkeys: 1`, `permissions: ['amounts.read']`.
    - "works during setup": without methods, 200 with `setupComplete: false`.
    - "addresses the property management with Sie".
    - "lists only configured providers": with `sso.google` in the config, `GET /api/auth-options` gives `{ sso: ['google'] }`; without it, `{ sso: [] }`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the queries, the guard, the decorators, the controllers and the filter change.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && vp check --deny-warnings`. Expected: PASS, and the 1a tests still pass (health is public).
- [ ] **Step 5: Commit.** `feat(api): add session guard and me endpoint`

### Task 4: Mail port and access mails

**Files:**
- Create: `apps/api/src/mail/mail-sender.ts`, `apps/api/src/mail/disabled-mail-sender.ts`, `apps/api/src/mail/mail.module.ts`, `apps/api/src/mail/access-mails.ts`, `apps/api/test/support/memory-mail-sender.ts`
- Test: `apps/api/test/access-mails.test.ts`

**Interfaces:**
- Consumes: `Role`, `formOfAddress` (Task 1).
- Produces:
  - `type OutgoingMail = { to: string; subject: string; text: string; kind: 'invitation' | 'reset' }`
  - `interface MailSender { readonly enabled: boolean; send(mail: OutgoingMail): Promise<void> }`
  - `MAIL_SENDER` injection token. `MailModule` (global) binds `DisabledMailSender` (`enabled: false`; `send` throws, because callers check `enabled` first).
  - `MemoryMailSender` (`enabled: true`, `sent: OutgoingMail[]`) for tests.
  - `accessMail(input: { name: string; roles: readonly Role[]; link: string; expiresAt: Date; purpose: 'invite' | 'reset' }): Omit<OutgoingMail, 'to'>`. Plain text, German, with the address from `formOfAddress`, the date formatted `dd.MM.yyyy` in `Europe/Berlin`, and `kind` `invitation` or `reset`. The exact texts:

| Purpose | Address | Subject | Text before the link | Text after the link |
|---|---|---|---|---|
| invite | du | `Einladung zu WEGweiser` | `Hallo {name},` / `du bist zu WEGweiser eingeladen, der gemeinsamen Arbeitsplattform von Beirat und Hausverwaltung. Über diesen Link richtest du deinen Zugang ein:` | `Der Link gilt bis zum {date} und funktioniert nur einmal.` / `Viele Grüße` / `WEGweiser` |
| invite | Sie | `Einladung zu WEGweiser` | `Guten Tag {name},` / `Sie sind zu WEGweiser eingeladen, der gemeinsamen Arbeitsplattform von Beirat und Hausverwaltung. Über diesen Link richten Sie Ihren Zugang ein:` | as above |
| reset | du | `Neuer Zugang zu WEGweiser` | `Hallo {name},` / `für deinen Zugang zu WEGweiser gibt es einen neuen Link. Über ihn richtest du deine Anmeldung neu ein:` | as above |
| reset | Sie | `Neuer Zugang zu WEGweiser` | `Guten Tag {name},` / `für Ihren Zugang zu WEGweiser gibt es einen neuen Link. Über ihn richten Sie Ihre Anmeldung neu ein:` | as above |

A `/` in the table separates paragraphs (blank line between them). The link stands alone on its own line between the two blocks.

- [ ] **Step 1: Write the failing tests** `access-mails.test.ts`:
  - "addresses the board with du": `roles: ['board']`; the text contains `du bist zu WEGweiser eingeladen` and the link on its own line.
  - "addresses the property management with Sie": the text contains `Guten Tag Max Muster,` and `richten Sie Ihren Zugang ein`.
  - "shows the expiry as a concrete date": `expiresAt: new Date('2027-01-08T10:00:00Z')` gives `bis zum 08.01.2027`.
  - "uses Berlin time for the date": `2027-01-08T23:30:00Z` gives `09.01.2027`.
  - "uses the reset wording": subject `Neuer Zugang zu WEGweiser`, `kind` `reset`.
  - "the disabled sender is off": `new DisabledMailSender().enabled` is `false`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the port, both senders, the module and `accessMail`.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && vp check --deny-warnings && pnpm cspell`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): add mail port and access mails`

### Task 5: Invitations, setup and the second-factor rules

**Files:**
- Create:
  - `apps/api/src/db/invitations-repository.ts`
  - `apps/api/src/auth/invitation-token.ts`, `apps/api/src/auth/invitation-plugin.ts`, `apps/api/src/auth/sign-in-rules.ts`
  - `apps/api/src/auth/account.controller.ts`
- Modify: `apps/api/src/auth/auth.ts`, `apps/api/src/db/sign-in-methods.ts`, `apps/api/test/auth-core.test.ts`, `apps/api/test/support/users.ts`
- Test: `apps/api/test/invitations.test.ts`, `apps/api/test/second-factor.test.ts`

**Interfaces:**
- Consumes: `buildAuthOptions`, `AUTH`, `createUser`, `signInAs`, `authPost` (Task 2); `loadPrincipalData`, `findUserIdByEmail`, `@AllowDuringSetup()`, `ApiCodeException` (Task 3); `acceptInvitationRequestSchema`, `createPasswordRequestSchema`, `isSetupComplete` (Task 1).
- Produces:
  - In `auth/invitation-token.ts`:
    - `INVITATION_VALIDITY_DAYS = 7`
    - `createInvitationToken(): { token: string; tokenHash: string }`: 32 random bytes as base64url (43 characters), and its SHA-256 as hex
    - `hashInvitationToken(token: string): string`
    - `invitationLink(appOrigin: string, token: string): string` = `${appOrigin}/einladung#${token}`
  - `createInvitationsRepository(db: Db)` in `db/invitations-repository.ts`, returning `InvitationsRepository`:
    - `create(input: { userId: string; purpose: 'invite' | 'reset'; tokenHash: string; createdBy: string | null; expiresAt: Date }): Promise<void>`: revokes the person's other open invitations in the same statement batch
    - `consume(tokenHash: string, now: Date): Promise<string | null>`: one atomic `UPDATE … SET used_at = now WHERE token_hash = … AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now` restricted to people without `deactivated_at`; it returns the `user_id` or `null` and also sets `email_verified`
    - `revokeOpen(userId: string): Promise<void>`
    - `findOpen(userId: string, now: Date): Promise<{ expiresAt: Date } | null>`
  - `invitationPlugin(invitations: InvitationsRepository)`: a Better Auth plugin (id `invitation`), built with `createAuthEndpoint` from `better-auth/api` and `setSessionCookie` from `better-auth/cookies`. Its endpoint is `POST /invitation/accept` with body `acceptInvitationRequestSchema`:
    - On success it consumes the token, creates a session with `ctx.context.internalAdapter.createSession(userId)`, sets the cookie and answers `{ ok: true }`.
    - Every failure answers 400 with code `INVITATION_INVALID`, whether the token is unknown, used, expired or revoked, or the person is deactivated. The answer never says which.
    - It is the pattern Better Auth's own magic-link plugin uses.
  - `createSignInRules(db: Db)` in `auth/sign-in-rules.ts`, merged into `buildAuthOptions`:
    - `hooks.before` (one `createAuthMiddleware`):
      - On `/sign-in/email`: when the person exists and has no verified TOTP, it throws the same `APIError` Better Auth throws for a wrong password (status and body identical). Before throwing, it hashes the given password once with `ctx.context.password.hash`, as Better Auth does for unknown addresses, so the response time does not tell the cases apart.
      - On `/passkey/delete-passkey`, `/two-factor/disable` and `/unlink-account`: it reads the session with `getSessionFromCtx`, computes the methods left after the removal (for `/unlink-account`, `providerId` `credential` removes the password), and throws 400 with code `LAST_SIGN_IN_METHOD` when `isSetupComplete` would become false.
    - `hooks.after` on `/two-factor/disable`: when the call succeeded, it deletes the person's `credential` account. A password counts only together with the authenticator app, so the two are removed together, and no password stays behind that can no longer sign in.
    - `databaseHooks.session.create.before`: returns `false` for a deactivated person, so no sign-in route creates a session.
  - `buildAuthOptions` adds `invitationPlugin` and the rate-limit rule `customRules: { '/invitation/accept': { window: 60, max: 5 } }`. TOTP backup codes stay at Better Auth's default but are never shown: a lost access is reset by an admin.
  - `POST /api/account/password` (`AccountController`, `@AllowDuringSetup()`, body `createPasswordRequestSchema`) answers 204. It creates the first password with `auth.api.setPassword({ body: { newPassword }, headers })` (a server-only Better Auth endpoint). It answers 409 `password_exists` when the person already has a credential account.
  - `createUser`'s `totp` method now uses the real flow (enable with the password, verify a code from `otpauth`), and returns the TOTP secret as `totpSecret`.

- [ ] **Step 1: Write the failing tests.**
  - `invitations.test.ts`. Invitations are created through the repository and `createInvitationToken`; Task 6 adds the service.
    - "accepting a valid link signs the person in": `authPost(app, API_PATHS.acceptInvitation)` with `{ token }` gives 200 with a `wg.session_token` cookie. With that cookie, `GET /api/me` gives `setupComplete: false`, and `users.email_verified` is `true`.
    - "a link works only once": the second POST gives 400, and the first session keeps working.
    - "an expired link is refused": `expires_at` one minute in the past gives 400.
    - "a newer link replaces the older one": after a second invitation for the same person, the first token gives 400 and the second 200.
    - "a deactivated person cannot accept": 400, and no `sessions` row exists.
    - "opening the link changes nothing": `GET /api/auth/invitation/accept` does not give 200, and the invitation is still unused.
    - "an invalid link does not say why": an unknown token and a used token give the same status and the same body.
    - "stores only the hash": the row's `token_hash` equals `hashInvitationToken(token)` and differs from `token`.
    - "limits guessing": the sixth POST within 60 seconds from one address gives 429.
  - `second-factor.test.ts`:
    - "setup with password and authenticator app completes the setup":
      1. accept
      2. `POST /api/account/password` with `{ password: 'ein-langes-Beispielpasswort' }` gives 204
      3. `POST /api/auth/two-factor/enable` with the password gives a `totpURI`
      4. `POST /api/auth/two-factor/verify-totp` with the current code from `otpauth` for the URI's secret
      5. `GET /api/me` gives `setupComplete: true`
    - "password sign-in asks for the code": after that setup, `POST /api/auth/sign-in/email` gives `twoFactorRedirect: true` and no `wg.session_token`. `verify-totp` with the current code then gives the session.
    - "a password without a verified authenticator app does not sign in": a person with a password and no TOTP gets the same status and body as for a wrong password.
    - "a second password is refused": `POST /api/account/password` again gives 409 `{ error: 'password_exists' }`.
    - "the last sign-in method cannot be removed": with password and TOTP only, `POST /api/auth/two-factor/disable` with the password gives 400 with code `LAST_SIGN_IN_METHOD`; with an additional passkey, it gives 200.
    - "turning off the authenticator app also removes the password": with passkey, password and TOTP, `POST /api/auth/two-factor/disable` with the password gives 200. Afterwards `loadPrincipalData` shows `password: false` and `totp: false`, and `POST /api/account/password` with a new password gives 204.
    - "a deactivated person gets no session": a deactivated person with password and TOTP gets no `sessions` row after the full sign-in, and no session cookie.
  - `auth-core.test.ts`: "issues a session for the right password" becomes "asks for the code after the right password" (a user with password and TOTP; body `twoFactorRedirect: true`).
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the token helpers, the repository, the plugin, the sign-in rules and `AccountController`. Passkey registration and passkey sign-in have no Vitest test, because Vitest has no WebAuthn; Playwright covers them with a virtual authenticator (Task 12).
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && vp check --deny-warnings`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): add invitations and second-factor rules`

### Task 6: People administration and the first-admin command

**Files:**
- Create:
  - `apps/api/src/db/users-repository.ts`
  - `apps/api/src/users/users.service.ts`, `apps/api/src/users/users.controller.ts`, `apps/api/src/users/users.module.ts`
  - `apps/api/src/cli/invite-first-admin.ts`
- Modify: `apps/api/src/app.module.ts`, `apps/api/package.json` (script `admin:invite-first`: `node dist/cli/invite-first-admin.js`)
- Test: `apps/api/test/users.test.ts`, `apps/api/test/invite-first-admin.test.ts`

**Interfaces:**
- Consumes: `createInvitationToken`, `invitationLink`, `INVITATION_VALIDITY_DAYS`, `createInvitationsRepository` (Task 5); `MAIL_SENDER`, `accessMail`, `MemoryMailSender` (Task 4); `loadPrincipalData`, `@RequireAppPermission`, `@CurrentPrincipal`, `ApiCodeException` (Task 3); the schemas, `isSetupComplete` and `hasAppPermission` (Task 1).
- Produces:
  - `createUsersRepository(db: Db)` in `db/users-repository.ts`, with these methods:
    - `transaction(fn)`, `list()`, `findById(id)`
    - `insertUser({ name, email, roles })`, `replaceRoles(userId, roles)`
    - `countActiveAdmins()`, `emailExists(email)`
    - `clearSignInMethods(userId)`: deletes passkeys, accounts, two-factor rows and sessions, and sets `two_factor_enabled` to false
    - `deleteSessions(userId)`, `setDeactivated(userId, at: Date | null)`
  - `UsersService`. Every method runs in one transaction and takes the actor's id first; this is the hook point for 1c:
    - `list(): Promise<Person[]>`, sorted by name with German collation.
    - `invite(actorId: string, input: InviteRequest): Promise<InvitationLinkResponse>`. An existing address gives 409 `email_taken`.
    - `inviteFirstAdmin(input: { name: string; email: string }): Promise<InvitationLinkResponse>`: roles `admin` and `board`, `created_by` null. It refuses with `Error('An admin already exists')` when any person has the role `admin`.
    - `setRoles(actorId: string, userId: string, roles: Role[]): Promise<void>`. Taking the admin role from the last active admin gives 409 `last_admin`.
    - `resetAccess(actorId: string, userId: string): Promise<InvitationLinkResponse>`: `clearSignInMethods`, then a `reset` invitation.
    - `deactivate(actorId: string, userId: string): Promise<void>`: sets `deactivated_at`, deletes the sessions and revokes open invitations. Deactivating oneself gives 409 `self_deactivation`, the last active admin 409 `last_admin`.
    - `reactivate(actorId: string, userId: string): Promise<InvitationLinkResponse>`: clears `deactivated_at`, clears the methods and creates an `invite` invitation.
    - Mail: when `MAIL_SENDER.enabled`, it sends `accessMail` and answers `mailSent: true`; otherwise `mailSent: false`. The link is always in the answer.
    - An unknown `userId` gives 404 `not_found`.
  - `UsersController` at `/api/users`, all routes `@RequireAppPermission('users.manage')`:

| Route | Answer |
|---|---|
| `GET /api/users` | 200 `PersonListResponse` |
| `POST /api/users` | 201 `InvitationLinkResponse` |
| `PUT /api/users/:id/roles` | 204 |
| `POST /api/users/:id/reset` | 201 `InvitationLinkResponse` |
| `POST /api/users/:id/deactivate` | 204 |
| `POST /api/users/:id/reactivate` | 201 `InvitationLinkResponse` |

  - The first-admin command in `cli/invite-first-admin.ts`:
    - `runInviteFirstAdmin(app: INestApplicationContext, argv: string[], print: (line: string) => void): Promise<number>`: reads `--name` and `--email`, calls `inviteFirstAdmin` and prints `Invitation link: <link>` and `Valid until: <dd.MM.yyyy>`. It returns 0, or 1 with a message (usage text for missing arguments, the service's message when an admin exists).
    - Run directly (`import.meta.main`), it creates `NestFactory.createApplicationContext(AppModule)` and exits with the returned code.
    - Its output is English, because it is an operator tool, like the 1a configuration errors.

- [ ] **Step 1: Write the failing tests.**
  - `users.test.ts`, with an Admin who has a passkey as the actor:
    - "only admins reach the people api": a Beirat person gets 403 `{ error: 'forbidden' }` on `GET /api/users`.
    - "invites a person and returns the link": `POST /api/users` with `{ name: 'Erika Beispiel', email: 'Erika@Example.org', roles: ['board'] }` gives 201:
      - `link` matches `^http://localhost:3000/einladung#[A-Za-z0-9_-]{43}$`
      - `expiresAt` is 7 days from now, within one minute
      - `mailSent` is `false`
      - the list shows `erika@example.org` with `state: 'setup_open'` and the same `invitationExpiresAt`
    - "mails the link when mail is on": with `MAIL_SENDER` overridden by `MemoryMailSender`, `mailSent` is `true` and one mail to `erika@example.org` contains the link.
    - "refuses a second person with the same address": 409 `{ error: 'email_taken' }`.
    - "changes roles": `PUT …/roles` with `{ roles: ['property_management'] }` gives 204, and the list shows the new role.
    - "keeps at least one admin": the only admin removing their own admin role gets 409 `{ error: 'last_admin' }`; with a second active admin, 204.
    - "a reset removes all sign-in methods and sessions": a person with a passkey and a session; after `POST …/reset`, their old cookie gets 401 on `GET /api/me`, `loadPrincipalData` shows no methods, and their previous invitation is revoked.
    - "deactivation ends sessions and voids links": after `POST …/deactivate`, the person's cookie gets 401, their open link gets 400 on accept, and the list shows `state: 'deactivated'`.
    - "an admin cannot deactivate themselves": 409 `{ error: 'self_deactivation' }`.
    - "reactivation gives a new link": 201, and the list shows `state: 'setup_open'`.
    - "an unknown person": `POST /api/users/<random uuid>/reset` gives 404 `{ error: 'not_found' }`.
    - "an invalid invitation": `roles: []` gives 400 `{ error: 'invalid_request' }`.
  - `invite-first-admin.test.ts`, with the app context of `createTestApp`:
    - "creates the first admin": `['--name', 'Erika Beispiel', '--email', 'erika@example.org']` returns 0, prints a line starting with `Invitation link: http://localhost:3000/einladung#`, and the person has the roles `admin` and `board`.
    - "refuses when an admin exists": returns 1 and prints `An admin already exists`.
    - "explains missing arguments": `[]` returns 1 and prints a usage line naming `--name` and `--email`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the repository, the service, the controller, the module and the command.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && pnpm --filter @wegweiser/api build && vp check --deny-warnings`. Expected: PASS, and `apps/api/dist/cli/invite-first-admin.js` exists.
- [ ] **Step 5: Commit.** `feat(api): add people administration`

### Task 7: Session store, guards and address in the web app

**Files:**
- Create:
  - `apps/web/src/app/auth/auth-client.ts`, `apps/web/src/app/auth/auth-actions.ts`
  - `apps/web/src/app/auth/session-store.ts`, `apps/web/src/app/auth/guards.ts`, `apps/web/src/app/auth/auth-error.interceptor.ts`
  - `apps/web/src/app/auth/address.ts`, `apps/web/src/app/auth/redirect-target.ts`
  - `apps/web/src/app/auth/testing/fake-auth-actions.ts`
- Modify:
  - `apps/web/package.json` (`better-auth`, `@better-auth/passkey`)
  - `apps/web/src/app/app.config.ts` (interceptor), `apps/web/src/app/app.ts`, `apps/web/src/app/app.routes.ts`
  - `apps/web/src/app/shell/shell.ts`, `shell.html`, `nav-items.ts`, `shell.stories.ts`
- Test: `session-store.spec.ts`, `guards.spec.ts`, `auth-actions.spec.ts`, `auth-error.interceptor.spec.ts`, `address.spec.ts`, `redirect-target.spec.ts` (all in `apps/web/src/app/auth/`)

**Interfaces:**
- Consumes: `meResponseSchema`, `MeResponse`, `AppPermission`, `FormOfAddress`, `API_PATHS`, `SsoProvider` (Task 1); the API from Tasks 3, 5 and 6.
- Produces:
  - `AUTH_CLIENT` injection token. Its factory is `createAuthClient({ baseURL: inject(DOCUMENT).location.origin, plugins: [passkeyClient(), twoFactorClient()] })` (from `better-auth/client`, `better-auth/client/plugins` and `@better-auth/passkey/client`).
  - `AuthActions` (root injectable). It is the only code that touches `AUTH_CLIENT`; components and stories use it or `FakeAuthActions`.
    - Result type: `type AuthResult<T = void> = { ok: true; value: T } | { ok: false; code: AuthErrorCode }`.
    - Error codes: `type AuthErrorCode = 'invalid_credentials' | 'invalid_code' | 'rate_limited' | 'cancelled' | 'last_sign_in_method' | 'session_not_fresh' | 'invitation_invalid' | 'password_exists' | 'unknown'`.
    - `toAuthErrorCode(error: { status?: number; code?: string } | null | undefined): AuthErrorCode` maps the Better Auth codes and statuses of the installed version (429 → `rate_limited`, a WebAuthn `NotAllowedError` → `cancelled`).
    - Methods:
      - `signInPasskey(): Promise<AuthResult>`
      - `signInPassword(email, password): Promise<AuthResult<'done' | 'totp'>>`
      - `verifyTotp(code): Promise<AuthResult>`
      - `acceptInvitation(token): Promise<AuthResult>` (HttpClient POST to `API_PATHS.acceptInvitation`)
      - `createPassword(password): Promise<AuthResult>` (HttpClient)
      - `addPasskey(name): Promise<AuthResult>`, `listPasskeys(): Promise<AuthResult<{ id: string; name: string; createdAt: Date }[]>>`, `deletePasskey(id): Promise<AuthResult>`
      - `enableTotp(password): Promise<AuthResult<{ totpUri: string }>>`, `confirmTotp(code): Promise<AuthResult>`, `disableTotp(password): Promise<AuthResult>`
      - `changePassword(current, next): Promise<AuthResult>`, `revokeOtherSessions(): Promise<AuthResult>`
      - `signInSocial(provider: SsoProvider): Promise<AuthResult>`, `linkSocial(provider, callbackPath: string): Promise<AuthResult>`, `unlinkSocial(provider): Promise<AuthResult>` (Task 13 uses these three)
      - `signOut(): Promise<void>`
  - `SessionStore` (root injectable):
    - `me: Signal<MeResponse | null>`
    - `status: Signal<'loading' | 'signed-out' | 'signed-in'>`
    - `address: Signal<FormOfAddress>` (`'Sie'` while signed out)
    - `can(permission: AppPermission): boolean`
    - `refresh(): Promise<void>` (HttpClient GET `API_PATHS.me`, parsed with `meResponseSchema`; 401, network errors and parse errors leave the store signed out)
    - `signOut(): Promise<void>` (`AuthActions.signOut`, clear, navigate to `/anmelden`)
  - Functional guards in `guards.ts`, each loading the store once when it is still `loading`:
    - `signedInGuard` redirects to `/anmelden?ziel=<url>`
    - `setupDoneGuard` redirects to `/einrichten`
    - `setupPendingGuard` redirects to `/` when the setup is complete
    - `signedOutGuard` redirects to `/`
    - `permissionGuard(permission: AppPermission)` redirects to `/`
  - `authErrorInterceptor`:
    - a 401 from `/api/` (except `API_PATHS.me` and `/api/auth/`) marks the store signed out and navigates to `/anmelden`
    - a 403 with `{ error: 'setup_required' }` navigates to `/einrichten`
  - `byAddress<T>(texts: { du: T; Sie: T }, address: FormOfAddress): T`. Components keep their texts in a constant and expose `computed(() => byAddress(TEXTS, store.address()))`.
  - `safeRedirectTarget(raw: string | null): string`: returns `raw` only when it starts with `/` but not `//` or `/\`, else `/`.
  - Routes:
    - top level: `anmelden` (sign-in, `signedOutGuard`), `einladung` (invitation, no guard), `einrichten` (setup, `signedInGuard` and `setupPendingGuard`)
    - a layout route with component `Shell` and `canMatch: [signedInGuard, setupDoneGuard]`, whose children are `''` (overview), `einstellungen`, `einstellungen/sicherheit` and `personen` (`permissionGuard('users.manage')`)
    - `**` (not found) at the top level
    - `App` renders only `<router-outlet />`; the 1a shell markup moves into `Shell` unchanged.
  - `NAV_ITEMS` entries gain `permission?: AppPermission`, and a new item `{ path: 'personen', label: 'Personen', icon: 'users', permission: 'users.manage' }`. Use `users` if `ICON_NAMES` has it, else `user`.
  - The shell shows only items the person may use. In the navigation it shows the person's name and a button `Abmelden`.

- [ ] **Step 1: Write the failing tests:**
  - `session-store.spec.ts`:
    - "loads the person": flush a Beirat `MeResponse`; `status()` is `'signed-in'` and `address()` is `'du'`.
    - "is signed out on 401".
    - "is signed out when the body does not match the schema".
    - "signing out clears the person and goes to the sign-in page".
  - `guards.spec.ts`:
    - signed out, `signedInGuard` on `/personen` gives a URL tree for `/anmelden` with the query parameter `ziel` set to `/personen`
    - setup open, `setupDoneGuard` gives `/einrichten`
    - setup complete, `setupPendingGuard` gives `/`
    - a Beirat person, `permissionGuard('users.manage')` gives `/`
  - `auth-actions.spec.ts`:
    - "maps Better Auth errors": status 429 gives `'rate_limited'`; the Better Auth codes `INVALID_EMAIL_OR_PASSWORD` and `INVALID_PASSWORD` give `'invalid_credentials'`, `INVALID_CODE` gives `'invalid_code'` and `SESSION_NOT_FRESH` gives `'session_not_fresh'`; a `NotAllowedError` gives `'cancelled'`; an unknown code gives `'unknown'`.
    - "reports the code step": a fake client answering `{ data: { twoFactorRedirect: true } }` gives `{ ok: true, value: 'totp' }`.
  - `auth-error.interceptor.spec.ts`: a 401 on `/api/users` navigates to `/anmelden`; a 401 on `/api/me` does not navigate; a 403 `setup_required` navigates to `/einrichten`.
  - `address.spec.ts`: `byAddress({ du: 'a', Sie: 'b' }, 'Sie')` is `'b'`.
  - `redirect-target.spec.ts`: `'/personen'` stays; `'//evil.example'`, `'/\\evil.example'`, `'https://evil.example'` and `null` give `'/'`.
  - `shell.stories.ts` gains:
    - "AdminNavigation": the navigation shows `Personen`.
    - "BoardNavigation": the navigation does not show `Personen`, the person's name is visible, and a button `Abmelden` exists.
- [ ] **Step 2: Run the tests.** `pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run test:stories`. Expected: FAIL.
- [ ] **Step 3: Implement** the client token, `AuthActions`, the store, the guards, the interceptor, the helpers, the routes and the shell changes. Placeholder pages for the routes of Tasks 8–10 are allowed until those tasks replace them.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run test:stories && pnpm --filter @wegweiser/web run build && pnpm --filter @wegweiser/web run lint:templates && vp check --deny-warnings && pnpm check:catalog`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(web): add session store, guards and address`

### Task 8: Sign-in page and invitation page

**Files:**
- Create: `apps/web/src/app/auth/sign-in-page.ts`, `sign-in-page.html`, `invitation-page.ts`, `invitation-page.html`, `webauthn-support.ts` (all in `apps/web/src/app/auth/`)
- Test: `apps/web/src/app/auth/sign-in-page.stories.ts`, `apps/web/src/app/auth/invitation-page.stories.ts`

**Interfaces:**
- Consumes: `AuthActions`, `FakeAuthActions`, `SessionStore`, `safeRedirectTarget` (Task 7); `WegLogoComponent`, `WordmarkComponent`, `IconComponent` (plan 1a).
- Produces:
  - `WEBAUTHN_SUPPORTED: InjectionToken<boolean>`, default `typeof PublicKeyCredential !== 'undefined'`.
  - `SignInPage` at `anmelden`, title `Anmelden – WEGweiser`, without the shell: the WEG logo, the wordmark, then:
    - `h1` `Anmelden`.
    - Button `Mit Passkey anmelden` (`wg-btn` primary), only when `WEBAUTHN_SUPPORTED`.
    - The text `oder`.
    - A form with `E-Mail-Adresse` (`type="email"`, `autocomplete="username webauthn"`), `Passwort` (`autocomplete="current-password"`) and the button `Anmelden`.
    - On `'totp'`, the form is replaced by the field `Code aus der Authenticator-App` (`inputmode="numeric"`, `autocomplete="one-time-code"`, 6 digits) with the button `Bestätigen`. Focus moves to the field.
    - On success: `SessionStore.refresh()`, then navigate to `safeRedirectTarget(ziel)`.
    - Errors as a `wg` alert with icon and word, focus on the alert:

| Code | Text |
|---|---|
| `invalid_credentials` | `E-Mail-Adresse oder Passwort stimmen nicht.` |
| `invalid_code` | `Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.` |
| `cancelled` and other passkey failures | `Die Anmeldung mit dem Passkey hat nicht geklappt. Bitte noch einmal versuchen oder E-Mail und Passwort nutzen.` |
| `rate_limited` | `Zu viele Versuche. Bitte in einer Minute noch einmal versuchen.` |
| `unknown` | `Die Anmeldung hat nicht geklappt. Bitte später noch einmal versuchen.` |

    - The hint `Kein Zugang mehr? Der Admin schickt einen neuen Einladungslink.`
  - `InvitationPage` at `einladung`, title `Einladung – WEGweiser`, without the shell:
    - It reads the token from `location.hash` once and removes the fragment with `history.replaceState`.
    - It sends nothing on load, so link previews and scanners cannot use the link.
    - With a well-formed token: `h1` `Willkommen bei WEGweiser`, the text `Mit dieser Einladung wird der Zugang zu WEGweiser eingerichtet. Das dauert etwa zwei Minuten.` and the button `Einladung annehmen`. On success: `SessionStore.refresh()`, then navigate to `/einrichten`.
    - `invitation_invalid` shows `Dieser Link ist abgelaufen oder wurde schon benutzt. Bitte beim Admin einen neuen Link anfordern.`
    - Without a well-formed token: `Dieser Link ist unvollständig. Bitte den ganzen Link aus der Einladung öffnen.`

- [ ] **Step 1: Write the failing stories with `play` functions.** They use `FakeAuthActions`, where each story sets the answers.
  - `sign-in-page.stories.ts`:
    - "Default": the button `Mit Passkey anmelden` and the labelled fields `E-Mail-Adresse` and `Passwort` are visible.
    - "CodeStep": after a submit answered with `'totp'`, the field `Code aus der Authenticator-App` is visible and focused.
    - "WrongPassword": the alert text `E-Mail-Adresse oder Passwort stimmen nicht.` is visible.
    - "NoPasskeySupport": with `WEBAUTHN_SUPPORTED` false, there is no passkey button, and the form is visible.
  - `invitation-page.stories.ts`:
    - "WithToken": the fake records no call before the click; after a click on `Einladung annehmen`, it records one `acceptInvitation` call with the token.
    - "UsedLink": the answer `invitation_invalid` shows the text for an expired link.
    - "IncompleteLink": an empty fragment shows the text for an incomplete link, and no button.
- [ ] **Step 2: Run the stories.** `pnpm --filter @wegweiser/web run test:stories`. Expected: FAIL.
- [ ] **Step 3: Implement** both pages and `WEBAUTHN_SUPPORTED`.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/web run test:stories && pnpm --filter @wegweiser/web run lint:templates && pnpm run lint:css && pnpm cspell && vp check --deny-warnings`. Expected: PASS in both themes, with no axe violations.
- [ ] **Step 5: Commit.** `feat(web): add sign-in and invitation pages`

### Task 9: Setup page and security settings

**Files:**
- Create:
  - `apps/web/src/app/auth/setup-page.ts`, `setup-page.html`
  - `apps/web/src/app/auth/totp-enrollment.ts`, `totp-enrollment.html`
  - `apps/web/src/app/auth/qr-code.ts`, `qr-code.html`
  - `apps/web/src/app/settings/security-page.ts`, `security-page.html`
- Modify: `apps/web/package.json` (`uqr`), `apps/web/src/app/settings/settings-page.html` (a link `Anmeldung und Sicherheit` to `/einstellungen/sicherheit`)
- Test: `apps/web/src/app/auth/qr-code.spec.ts`, `setup-page.stories.ts`, `totp-enrollment.stories.ts`, `apps/web/src/app/settings/security-page.stories.ts`

**Interfaces:**
- Consumes: `AuthActions`, `SessionStore`, `byAddress` (Task 7); `WEBAUTHN_SUPPORTED` (Task 8).
- Produces:
  - `QrCodeComponent` (`wg-qr-code`), input `value: string` (required). It renders `<svg role="img" aria-label="QR-Code für die Authenticator-App" viewBox="0 0 {size} {size}">` with one `<rect>` per dark module of `encode(value)` from `uqr`, on a light plate with token colors. It renders through the template, never through `innerHTML`: Trusted Types (Task 11) forbid that.
  - `TotpEnrollmentComponent`, input `password: string`, output `done`. It calls `enableTotp` and shows:
    - the QR code
    - the line `Oder diesen Schlüssel von Hand eingeben:` with the secret from the URI's `secret` parameter, in groups of four
    - the code field `Code aus der Authenticator-App` with the button `Bestätigen`, which calls `confirmTotp`
  - `SetupPage` at `einrichten`, title `Zugang einrichten – WEGweiser`, without the shell. Texts are listed as du / Sie:
    - `h1` `Zugang einrichten`, lead `Wie möchtest du dich künftig anmelden?` / `Wie möchten Sie sich künftig anmelden?`.
    - Card `Passkey (empfohlen)`: `Du meldest dich mit Fingerabdruck, Gesicht oder der PIN deines Geräts an. Ein Passwort brauchst du dann nicht.` / `Sie melden sich mit Fingerabdruck, Gesicht oder der PIN Ihres Geräts an. Ein Passwort brauchen Sie dann nicht.` Button `Passkey einrichten` calls `addPasskey('Passkey vom {dd.MM.yyyy}')`. Without WebAuthn the card shows `Dieses Gerät unterstützt keine Passkeys.` instead of the button.
    - Card `Passwort und Authenticator-App`:
      - The fields `Passwort` and `Passwort wiederholen` (`autocomplete="new-password"`), with the errors `Mindestens 12 Zeichen.` and `Die Passwörter stimmen nicht überein.`, then the button `Weiter`.
      - The password is created with `createPassword`, then `TotpEnrollmentComponent` runs.
      - Resume: when `methods.password` is `true` and `methods.totp` is `false` (the person set a password and left before the app step), the card shows `Das Passwort ist schon gespeichert. Es fehlt nur noch die Authenticator-App.`, one field `Passwort` (`autocomplete="current-password"`) and the button `Weiter`, which passes the password to `TotpEnrollmentComponent`. A wrong password (`invalid_credentials`) shows `Das Passwort stimmt nicht.`
      - The hint `Dafür brauchst du eine Authenticator-App auf dem Handy, zum Beispiel die von Google oder Microsoft.` / `Dafür brauchen Sie eine Authenticator-App auf dem Handy, zum Beispiel die von Google oder Microsoft.`
    - When done: `h2` `Geschafft`, `Dein Zugang ist eingerichtet.` / `Ihr Zugang ist eingerichtet.`, and the suggestion card `Zweiten Zugang einrichten`:
      - Text: `Mit einem zweiten Zugang, zum Beispiel einem Passkey auf einem weiteren Gerät, kommst du auch hinein, wenn ein Gerät verloren geht.` / `Mit einem zweiten Zugang, zum Beispiel einem Passkey auf einem weiteren Gerät, kommen Sie auch hinein, wenn ein Gerät verloren geht.`
      - Buttons `Jetzt einrichten` (to `/einstellungen/sicherheit`) and `Später` (to `/`).
      - A second method is recommended, not required (decided by Alex on 2026-12-16).
    - Before each navigation it calls `SessionStore.refresh()`.
  - `SecurityPage` at `einstellungen/sicherheit`, title `Sicherheit – WEGweiser`, sections:
    - `Passkeys`: a list with name and `angelegt am {dd.MM.yyyy}`, the button `Passkey hinzufügen`, and per item `Entfernen` with a confirmation dialog.
    - `Passwort und Authenticator-App`, one sign-in method:
      - State `Eingerichtet` or `Nicht eingerichtet` (icon and word).
      - Not set up: the button `Einrichten` runs the same steps as the setup page card, including the resume case.
      - Set up: `Passwort ändern` (`Aktuelles Passwort`, `Neues Passwort`) and `Entfernen`. Removing asks for the password and confirms with `Passwort und Authenticator-App werden entfernt. Die Anmeldung geht danach nur noch mit den anderen Zugängen.`, then calls `disableTotp` (the API removes the password with it, Task 5).
    - `Angemeldete Geräte`: the button `Auf allen anderen Geräten abmelden`.
    - When `setupComplete` rests on one method only: the hint `Es ist nur ein Zugang eingerichtet. Mit einem zweiten kommst du auch hinein, wenn ein Gerät verloren geht.` / `… kommen Sie auch hinein …`.
    - Errors:

| Code | Text |
|---|---|
| `last_sign_in_method` | `Das ist der letzte Zugang. Bitte zuerst einen anderen einrichten.` |
| `invalid_credentials` | `Das Passwort stimmt nicht.` |
| `session_not_fresh` | `Bitte zur Sicherheit erst ab- und wieder anmelden.` |
| `invalid_code` | as on the sign-in page |

- [ ] **Step 1: Write the failing tests.**
  - `qr-code.spec.ts`:
    - "renders one square per dark module": for `otpauth://totp/WEGweiser:max%40example.org?secret=ABC2DEF3GHI4JKL5&issuer=WEGweiser`, the number of `rect` elements equals the number of `true` cells in `encode(value).data`.
    - "has an accessible name": `role="img"` with the label above.
  - `setup-page.stories.ts`:
    - "ChooseMethodBoard": the lead `Wie möchtest du dich künftig anmelden?` and both cards are visible.
    - "ChooseMethodManagement": a HV person sees `Wie möchten Sie sich künftig anmelden?`.
    - "NoPasskeySupport": `Dieses Gerät unterstützt keine Passkeys.` is visible, and no button `Passkey einrichten`.
    - "PasswordRules": 11 characters show `Mindestens 12 Zeichen.`; two different values show `Die Passwörter stimmen nicht überein.`
    - "ResumeAfterPassword": with `methods: { passkeys: 0, password: true, totp: false, sso: [] }`, the card shows `Das Passwort ist schon gespeichert. …` and one field `Passwort`, and no field `Passwort wiederholen`.
    - "Done": after the fake confirms the passkey, `Geschafft` and the buttons `Jetzt einrichten` and `Später` are visible.
  - `totp-enrollment.stories.ts`:
    - "ShowsSecret": for the URI above, the QR code and `ABC2 DEF3 GHI4 JKL5` are visible.
    - "WrongCode": `Der Code stimmt nicht. …` is visible.
  - `security-page.stories.ts`:
    - "OnePasskey": the hint about a second access is visible.
    - "LastMethod": removing the only passkey shows `Das ist der letzte Zugang. …`.
- [ ] **Step 2: Run the tests.** `pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run test:stories`. Expected: FAIL.
- [ ] **Step 3: Implement** the components and pages.
- [ ] **Step 4: Run the checks.** As in Task 8, plus `pnpm --filter @wegweiser/web test`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(web): add setup and security pages`

### Task 10: People administration page

**Files:**
- Create:
  - `apps/web/src/app/people/people-api.ts`
  - `apps/web/src/app/people/people-page.ts`, `people-page.html`
  - `apps/web/src/app/people/person-dialog.ts`, `person-dialog.html`
  - `apps/web/src/app/people/link-panel.ts`, `link-panel.html`
- Test: `apps/web/src/app/people/people-api.spec.ts`, `people-page.stories.ts`, `person-dialog.stories.ts`, `link-panel.stories.ts`

**Interfaces:**
- Consumes: `personListResponseSchema`, `invitationLinkResponseSchema`, `inviteRequestSchema`, `ROLES`, `ROLE_LABELS`, `ApiErrorCode`, `API_PATHS` (Task 1); the routes of Task 6.
- Produces:
  - `PeopleApi` (root injectable):
    - `people: HttpResourceRef<PersonListResponse | undefined>`
    - `invite(input: InviteRequest): Promise<ApiResult<InvitationLinkResponse>>`
    - `setRoles(id, roles): Promise<ApiResult>`
    - `reset(id): Promise<ApiResult<InvitationLinkResponse>>`
    - `deactivate(id): Promise<ApiResult>`
    - `reactivate(id): Promise<ApiResult<InvitationLinkResponse>>`
    - `ApiResult<T = void> = { ok: true; value: T } | { ok: false; error: ApiErrorCode }`. Responses are parsed with the schemas. Every success reloads `people`.
  - `PeoplePage` at `personen`, title `Personen – WEGweiser`:
    - `h1` `Personen` and the button `Person einladen`.
    - A `wg` table with the columns `Name`, `E-Mail`, `Rollen` (chips with `ROLE_LABELS`) and `Stand`. Status always shows icon and word:

| State | Text | Icon | Variant |
|---|---|---|---|
| `active` | `Aktiv` | `check-circle` | success |
| `setup_open`, with a link | `Einladung offen bis {dd.MM.yyyy}` | `hourglass` | warning |
| `setup_open`, without a link | `Einrichtung offen` | `circle-dashed` | neutral |
| `deactivated` | `Deaktiviert` | `x-circle` | neutral |

    - Row actions: `Rollen ändern`, `Zugang zurücksetzen`, then `Deaktivieren`, or `Wieder aktivieren` for a deactivated person.
    - Confirmation dialogs (`wg` dialog):
      - Reset: `Alle Anmeldewege von {name} werden entfernt, und alle Geräte werden abgemeldet. {name} bekommt einen neuen Link, der 7 Tage gilt.` Buttons `Zurücksetzen` and `Abbrechen`.
      - Deactivate: `{name} kann sich danach nicht mehr anmelden. Offene Links werden ungültig.` Buttons `Deaktivieren` and `Abbrechen`.
    - Errors as an alert:

| Code | Text |
|---|---|
| `email_taken` | `Für diese E-Mail-Adresse gibt es schon einen Zugang.` |
| `last_admin` | `Es muss mindestens einen Admin geben.` |
| `self_deactivation` | `Das eigene Konto kann nicht deaktiviert werden.` |
| other | `Das hat nicht geklappt. Bitte noch einmal versuchen.` |

  - `PersonDialogComponent`:
    - Mode `invite` has the fields `Name`, `E-Mail-Adresse` and the checkbox group `Rollen` (all six roles with labels), and the button `Einladen`.
    - Mode `roles` has only the checkboxes, and the button `Speichern`.
    - Validation messages: `Bitte einen Namen eingeben.`, `Bitte eine gültige E-Mail-Adresse eingeben.`, `Bitte mindestens eine Rolle wählen.`
  - `LinkPanelComponent`, input `result: InvitationLinkResponse`, `name: string`:
    - The heading `Link für {name}`, a read-only field with the link, and the button `Link kopieren`, which uses `navigator.clipboard.writeText` and then shows `Kopiert`.
    - The text `Gültig bis {dd.MM.yyyy}. Der Link funktioniert nur einmal.`
    - The mail state: `Die E-Mail mit dem Link ist verschickt.` when `mailSent`, otherwise `Es wurde keine E-Mail verschickt. Bitte den Link selbst weitergeben.`

- [ ] **Step 1: Write the failing tests.**
  - `people-api.spec.ts`:
    - "parses the list"
    - "returns the error code of a refused change": a 409 `{ error: 'last_admin' }` gives `{ ok: false, error: 'last_admin' }`
    - "rejects a body that does not match the schema": the result is `{ ok: false, error: 'request_failed' }`
  - `people-page.stories.ts`:
    - "List": Erika Beispiel (Beirat, `active`), Max Muster (HV, `setup_open` until 08.01.2027) and Paula Probe (Beirat, `deactivated`); each `Stand` shows its icon and word.
    - "LastAdminError": the alert `Es muss mindestens einen Admin geben.` is visible.
  - `person-dialog.stories.ts`:
    - "InviteValidation": submitting empty shows the three validation messages.
    - "InviteFlow": filling in and submitting emits the normalized request.
  - `link-panel.stories.ts`:
    - "WithoutMail": the link, `Gültig bis 08.01.2027. …` and `Es wurde keine E-Mail verschickt. …` are visible.
    - "Copy": with `navigator.clipboard` stubbed, the click shows `Kopiert`, and the stub received the link.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the service, the page and both components.
- [ ] **Step 4: Run the checks.** As in Task 9. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(web): add people administration page`

### Task 11: Content security policy and security headers

**Files:**
- Create: `apps/api/src/security/content-security-policy.ts`, `apps/web/public/boot-theme.js`
- Modify:
  - `apps/api/src/security-headers.ts`, `apps/api/src/configure-app.ts`
  - `apps/web/src/index.html`, `apps/web/angular.json`
  - `e2e/tests/security-headers.spec.ts`
- Test: `apps/api/test/security-headers.test.ts`, `tools/test/index-html.test.ts`, `e2e/tests/csp.spec.ts`

**Interfaces:**
- Consumes: `SECURITY_HEADERS` and its pin test (Task 0), `configureApp`, `createTestApp` and the Vercel build output (plan 1a).
- Produces:
  - `CSP_DIRECTIVES: Readonly<Record<string, readonly string[]>>`, and `CONTENT_SECURITY_POLICY: string` serialized from it (`name value; name value`). The directives:
    - `default-src 'self'`
    - `script-src 'self'`
    - `style-src 'self' 'unsafe-inline'`. Angular inserts component styles at run time, and a static SPA has no per-response nonce; Angular's security guide recommends this.
    - `img-src 'self'`
    - `font-src 'self'`
    - `connect-src 'self'`
    - `object-src 'none'`
    - `base-uri 'self'`
    - `form-action 'self'`
    - `frame-ancestors 'none'`
    - `require-trusted-types-for 'script'`
    - `trusted-types angular angular#bundler`
  - Left out on purpose:
    - `upgrade-insecure-requests`: it breaks the Docker stack on `http://localhost`, and Vercel serves only HTTPS.
    - Provider hosts: Better Auth's SSO start is a `fetch` followed by a top-level navigation, which needs neither `connect-src` nor `form-action` for Google or Microsoft.
  - `PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=(), publickey-credentials-create=(self), publickey-credentials-get=(self)'`.
  - `SECURITY_HEADERS` gains `Content-Security-Policy` (`CONTENT_SECURITY_POLICY`) and `Permissions-Policy` (`PERMISSIONS_POLICY`). Neither depends on the request, so the app (Docker image and Vercel Function, static files included) and the routes of Vercel's build output send both from the constant, as with the Task 0 headers. helmet's own CSP stays off (`contentSecurityPolicy: false`), and helmet 9 stays for its remaining defaults.
  - The pin test of `SECURITY_HEADERS` lists the two new entries. The Task 0 tests for the Docker path and the build output compare with the constant, so they cover both entries without a copy of the values.
  - `index.html` loads `<script src="boot-theme.js"></script>` in `<head>` instead of the inline script. The file holds the same logic, and the blocking script still runs before the first paint.
  - `angular.json`:
    - the production build sets `"optimization": { "scripts": true, "styles": { "minify": true, "inlineCritical": false }, "fonts": true }`, because the inline script of critical-CSS inlining is blocked by `script-src 'self'`
    - `serve` sends the policy as `Content-Security-Policy-Report-Only`, so development shows violations in the console without blocking

- [ ] **Step 1: Write the failing tests.**
  - `security-headers.test.ts` (Docker path, `createTestApp` with a temp `webDistDir` as in 1a's `web-serving.test.ts`):
    - "sends the policy on api responses": `GET /api/health` has `content-security-policy` equal to `CONTENT_SECURITY_POLICY`.
    - "sends the policy on the app and static files": `GET /` and `GET /app.js` have the same header.
    - "sends the permissions policy": `permissions-policy` equals `PERMISSIONS_POLICY`.
    - "allows no inline script": the `script-src` directive is exactly `['\'self\'']`.
  - `e2e/tests/security-headers.spec.ts` (Task 0) adds `Content-Security-Policy` and `Permissions-Policy` to the names it checks on the real domain.
  - `tools/test/index-html.test.ts`, "has no inline script": `apps/web/src/index.html` has no `<script>` element without a `src` attribute.
  - `e2e/tests/csp.spec.ts`:
    - An init script collects `securitypolicyviolation` events into `window.__cspViolations`.
    - "no violations on the sign-in page" (`@smoke`): after loading `/anmelden`, the list is empty.
    - "no violations on the signed-in pages": with the admin's state (Task 12), the list is empty for `/`, `/einstellungen`, `/einstellungen/sicherheit` and `/personen`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the constants, the two `SECURITY_HEADERS` entries, the boot script file and the Angular config. First check `apps/web/src/design/bundle.css` and `tokens.css` for `data:` URLs. If any exist, add `data:` to `img-src`, with a comment in `content-security-policy.ts` naming the file.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && pnpm --filter @wegweiser/tools test && pnpm --filter @wegweiser/web run build && pnpm --filter @wegweiser/e2e run test:e2e`. Expected: PASS. This includes 1a's test "dark system preference applies before first paint", which proves the boot script file.
- [ ] **Step 5: Commit.** `feat: add content security policy`

### Task 12: End-to-end flows

**Files:**
- Create:
  - `e2e/support/virtual-authenticator.ts`, `e2e/support/totp.ts`, `e2e/support/stack.ts`
  - `e2e/tests/auth.setup.ts`
  - `e2e/tests/invitation-passkey.spec.ts`, `e2e/tests/password-totp.spec.ts`, `e2e/tests/people.spec.ts`, `e2e/tests/access.spec.ts`
- Modify:
  - `e2e/playwright.config.ts`, `e2e/package.json` (`otpauth`)
  - `e2e/tests/shell.spec.ts`, `e2e/tests/settings.spec.ts`, `e2e/tests/a11y.spec.ts`, `e2e/tests/platform.spec.ts`
  - `compose.yaml`, `.gitignore` (`e2e/.auth/`)

**Interfaces:**
- Consumes: the whole app, the first-admin command (Task 6), the Docker stack (plan 1a).
- Produces:
  - `addVirtualAuthenticator(page: Page): Promise<void>`: a CDP session with `WebAuthn.enable` and `WebAuthn.addVirtualAuthenticator` and the options `{ protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true }`. All projects run Chromium (plan 1a).
  - `totpCode(secret: string): string`: `otpauth`, SHA1, 6 digits, 30 seconds.
  - `inviteFirstAdmin(): Promise<string>`: runs `docker compose exec -T app node dist/cli/invite-first-admin.js --name "Erika Beispiel" --email erika@example.org` from the repository root and returns the link. When the command refuses because an admin exists, it fails with the hint `Reset the local stack: docker compose down -v`.
  - The setup project `setup` (`testMatch: /auth\.setup\.ts/`). The other projects depend on it and use `storageState: 'e2e/.auth/admin.json'`, unless a test signs in itself. The setup:
    1. invites the first admin
    2. opens the link with a virtual authenticator and accepts
    3. sets up a passkey and chooses `Später`
    4. saves the storage state
  - `compose.yaml`: the service `app` gets `APP_ORIGIN=http://localhost:8080` and an `AUTH_SECRET` of at least 32 characters, both marked in a comment as values for the local stack only.
  - Tests tagged `@smoke` stay safe against production: they read without signing in and change nothing.

- [ ] **Step 1: Adapt the 1a tests to the signed-in app.** They use the admin's storage state. Signed-out variants that can run against production keep `@smoke`:
  - "shows the shell with wordmark and title" uses the admin's state and loses `@smoke`.
  - "reload on a deep link returns the app" becomes `@smoke` signed out: `goto('/einstellungen')`, then `reload()`, the URL ends with `/anmelden?ziel=%2Feinstellungen`, and the heading `Anmelden` is visible. That proves it is the app, not JSON.
  - "no request leaves the origin" and "fonts are self-hosted and load" run signed out on `/anmelden` (`@smoke`).
- [ ] **Step 2: Write the failing tests.**
  - `access.spec.ts`:
    - "signed-out visitors land on the sign-in page" (`@smoke`): `goto('/')` ends on `/anmelden`, with the heading `Anmelden`.
    - "the api refuses requests without a session" (`@smoke`): `request.get('/api/me')` gives 401 `{ error: 'unauthenticated' }`.
    - "the people page is for admins only": a Beirat person (set up in the test through the people page and a passkey) gets redirected from `/personen` to `/`.
  - `invitation-passkey.spec.ts`, "an invited person sets up a passkey and signs in with it":
    1. The admin invites Max Muster with the role `Hausverwaltung` and reads the link from the link panel.
    2. In a new context with a virtual authenticator, the link opens. No request to the accept path happens before the click.
    3. After `Einladung annehmen`, the setup page shows `Wie möchten Sie sich künftig anmelden?`.
    4. `Passkey einrichten`, then `Geschafft`, then `Später`, and the overview is shown.
    5. `Abmelden`, then `Mit Passkey anmelden`, and the overview is shown.
    6. Opening the same link again and clicking shows the text for an expired link.
  - `password-totp.spec.ts`:
    - "an invited person sets up password and authenticator app":
      1. The admin invites Paula Probe with the role `Beirat`.
      2. Accept, then the card `Passwort und Authenticator-App`, the password twice and `Weiter`.
      3. The secret is read from the manual-entry text and `totpCode` gives the code. After `Bestätigen`, `Geschafft` appears.
      4. `Abmelden`. Signing in with e-mail and password asks for the code; with the code, the overview is shown.
    - "a wrong code is refused": the code `000000` shows `Der Code stimmt nicht. …`.
  - `people.spec.ts`:
    - "a reset ends the person's sessions": a set-up person is signed in in a second context. After the admin resets them, the person's next navigation ends on `/anmelden`, and the people list shows `Einladung offen bis …`.
    - "deactivation locks the person out": after the admin deactivates the person, their next navigation ends on `/anmelden`, and their open link shows the text for an expired link.
    - "a new role changes the navigation": after the admin gives the person the role `Admin`, the person's navigation shows `Personen` after a reload.
  - `a11y.spec.ts` checks these paths in light and dark: `/anmelden` (signed out), `/einladung#` with a well-formed dummy token, `/einrichten` (a fresh setup session), `/einstellungen/sicherheit` and `/personen`.
- [ ] **Step 3: Run the tests.** `pnpm --filter @wegweiser/shared build && pnpm --filter @wegweiser/e2e run test:e2e`. Expected: FAIL only where behavior is missing. Fix the app code, never by weakening a test. Then all tests PASS in both projects.
- [ ] **Step 4: Lint.** `vp check --deny-warnings`. Expected: PASS.
- [ ] **Step 5: Commit.** `test(e2e): add sign-in, invitation and people flows`

### Task 13: SSO with Google and Microsoft

Built last, as spec §12.1 says.

**Files:**
- Create: `apps/web/src/app/auth/sso-buttons.ts`, `apps/web/src/app/auth/sso-buttons.html`
- Modify:
  - `apps/api/src/auth/auth.ts`, `.env.example`
  - `apps/web/src/app/auth/sign-in-page.*`, `setup-page.*`, `apps/web/src/app/settings/security-page.*` and their stories
- Test: `apps/api/test/sso.test.ts`, `apps/web/src/app/auth/sso-buttons.stories.ts`

**Interfaces:**
- Consumes: `AppConfig.sso`, `buildAuthOptions`, `GET /api/auth-options` (Tasks 2–3); `signInSocial`, `linkSocial`, `unlinkSocial` (Task 7); the keep-a-method rule for `/unlink-account` (Task 5).
- Produces:
  - `buildAuthOptions` adds `socialProviders` for the configured providers only:
    - `google: { clientId, clientSecret, disableSignUp: true, disableImplicitSignUp: true, prompt: 'select_account' }`
    - `microsoft: { clientId, clientSecret, tenantId: 'common', disableSignUp: true, disableImplicitSignUp: true, prompt: 'select_account' }`. The `common` tenant takes work and personal accounts.
  - It also sets `account: { accountLinking: { enabled: true, disableImplicitLinking: true, allowDifferentEmails: true, trustedProviders: [] } }`. Different addresses are allowed because linking happens only from inside the person's own session; a person's Google address may differ from the invited one.
  - `SsoButtonsComponent`, inputs `providers: SsoProvider[]` and `mode: 'sign-in' | 'link'`:

| Mode | Button labels | Calls |
|---|---|---|
| `sign-in` | `Mit Google anmelden`, `Mit Microsoft anmelden` | `signInSocial(provider)`, with `callbackURL: '/'` and `errorCallbackURL: '/anmelden?fehler=sso'` |
| `link` | `Google-Konto verknüpfen`, `Microsoft-Konto verknüpfen` | `linkSocial(provider, callbackPath)` |

    Text buttons only: no provider logos, because brand assets would be external.
  - On the sign-in page, under the form, for the providers from `GET /api/auth-options`. `?fehler=sso` shows `Dieses Konto ist mit keinem Zugang verknüpft. Ein Google- oder Microsoft-Konto lässt sich erst nach der Einrichtung über den Einladungslink verwenden.`
  - On the setup page, a third card `Google oder Microsoft`, only when providers are configured:
    - Text: `Du meldest dich mit deinem Google- oder Microsoft-Konto an. Die Sicherheit hängt dann an diesem Konto: Schalte dort die Bestätigung in zwei Schritten ein.` / `Sie melden sich mit Ihrem Google- oder Microsoft-Konto an. Die Sicherheit hängt dann an diesem Konto: Schalten Sie dort die Bestätigung in zwei Schritten ein.`
    - `callbackPath` is `/einrichten`. After the return, the page sees `setupComplete` and shows `Geschafft`.
  - On the security page, a section `Google und Microsoft`: linked accounts with `Verknüpfung lösen`, the keep-a-method rule showing its message, and link buttons for the providers not linked yet. `callbackPath` is `/einstellungen/sicherheit`.

- [ ] **Step 1: Write the failing tests.**
  - `sso.test.ts`, with test credentials in the config such as `GOOGLE_CLIENT_ID=test-google`, never real ones:
    - "starts the Google flow with the right callback": `authPost(app, '/api/auth/sign-in/social')` with `{ provider: 'google', callbackURL: '/' }` gives a `url` with the host `accounts.google.com` and `redirect_uri=http://localhost:3000/api/auth/callback/google`.
    - "uses Microsoft's common tenant": the `url` path contains `/common/oauth2/v2.0/authorize`.
    - "offers only configured providers": with only Google configured, `provider: 'microsoft'` does not give a `url`.
    - "never signs up or links by e-mail": `buildAuthOptions(...)` has `disableSignUp: true` for both providers, `account.accountLinking.disableImplicitLinking: true` and empty `trustedProviders`.
    - "the last SSO account cannot be unlinked": a person with only a Google account gets 400 with code `LAST_SIGN_IN_METHOD` on `POST /api/auth/unlink-account` with `{ providerId: 'google' }`.
  - `sso-buttons.stories.ts`:
    - "SignIn": both sign-in labels are visible.
    - "LinkGoogleOnly": only `Google-Konto verknüpfen` is visible.
  - Sign-in page story "SsoNotLinked": `?fehler=sso` shows the text above.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the options, the component and the three page changes.
- [ ] **Step 4: Run the checks.** `pnpm --filter @wegweiser/api test && pnpm --filter @wegweiser/web run test:stories && vp check --deny-warnings`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: add sign-in with google and microsoft`
- [ ] **Step 6: Check with real accounts after #77 and #78.** On production, a set-up test person of Alex links a Google account and a Microsoft account in the security settings, signs out and signs in with each. A Microsoft personal account is part of the check. Whether its e-mail claim works for linking was not verified. If personal accounts fail, **stop and ask Alex** whether Microsoft should accept work accounts only (`tenantId: 'organizations'`).

### Task 14: Custom domain, deploy configuration and docs

**Files:**
- Create: `.changeset/sign-in-and-roles.md`
- Modify:
  - `README.md`, `.github/CONTRIBUTING.md`, `AGENTS.md`
  - `docs/agents/security.md` (created in Task 0), `docs/agents/testing.md`, `docs/agents/tooling.md`
  - `.cspell.json` and `.codebook.toml` (through `pnpm cspell:sync`)

**Interfaces:**
- Consumes: everything above; the prerequisites from Alex.
- Produces:
  - `docs/agents/security.md` gets the sign-in rules (the baseline rules from Task 0 stay):
    - deny by default, with `@Public()` and `@AllowDuringSetup()` only with a comment
    - rights only through the shared functions
    - no tokens, secrets or links in logs
    - invitation tokens hashed and carried in the fragment
    - SSO only by explicit linking
    - no Better Auth `admin` plugin and no impersonation
    - the CSP only through `SECURITY_HEADERS`, and no inline scripts
    - the amounts rule
    - the first-admin command never in a workflow
  - The `AGENTS.md` pointer line comes from Task 0 and already names sign-in, sessions, roles and rights.
  - README sections:
    - sign-in in development (`APP_ORIGIN=http://localhost:4200`, `AUTH_SECRET`, passkeys work on `localhost`)
    - the first admin
    - the Vercel variables
    - preview deployments (no sign-in there)
    - the mail behavior until 1c (links are forwarded by hand)
  - A changeset (`minor` for `@wegweiser/api` and `@wegweiser/web`): "Add sign-in, invitations and roles".

- [ ] **Step 1: Write the docs** above, and update `docs/agents/testing.md` (virtual authenticator, the admin storage state, `@smoke` stays signed out) and `docs/agents/tooling.md` (the Better Auth group and why the three packages share one version). Run `pnpm cspell:sync`, then `pnpm cspell`.
- [ ] **Step 2: Run the full suite.** `pnpm run ci`. Expected: PASS end to end.
- [ ] **Step 3: Check a preview before merging,** with #76 done. As in 1a Task 10 Step 6: `vercel pull`, `vercel build`, `vercel deploy --prebuilt` without `--prod`. Alex opens the preview in his signed-in browser and checks:
  - `/` ends on `/anmelden`, and the page has no console errors about the content security policy.
  - `curl -sI` on `/anmelden` and `/api/health` (with Vercel's preview bypass, or in the browser's network panel) shows every header of `SECURITY_HEADERS` with its value, each name once (Vercel adds a `Strict-Transport-Security` of its own on its domains; if it shows twice or with another value, stop and tell Alex), and `cache-control: no-store` on `/api/health`.
  - `/api/me` answers 401 `{"error":"unauthenticated"}`.

  Passkeys and sign-in cannot be checked on previews, because `APP_ORIGIN` is the production origin. If the Vercel Toolbar is blocked by the policy on previews, switch the toolbar off for the project instead of loosening the policy.
- [ ] **Step 4: Commit, push and open the pull request.**
  - Commit `docs: document sign-in, roles and deploy`.
  - Push `feat/10-stage-1b-sign-in` and open the pull request with `Part of #10` in its body, not `Closes #10`: the epic stays open until the owner steps after the merge (#46, #79) are done, and closes with its last sub-issue.
  - Expected: all CI jobs green.
- [ ] **Step 5: Custom domain (#46).**
  - Alex adds `beirat.weg-ths.de` to the project `wegweiser` (Settings → Domains) and creates the project-specific CNAME record that Vercel shows at INWX. The certificate is issued automatically.
  - Then the GitHub variable `APP_URL` becomes `https://beirat.weg-ths.de`.
  - Expected after the merge: `deploy` runs green, including the `@smoke` tests against the custom domain, and `curl -s https://beirat.weg-ths.de/api/health` reports the commit.
- [ ] **Step 6: First admin (#79).**
  - Alex runs locally, with the direct database URL from the Neon console. `readConfig` requires `AUTH_SECRET` and the two `WEG_*` variables (`WEG_ADDRESS`, `WEG_CONTACT_EMAIL`), but the invitation path uses none of them, so throwaway values are enough and the production secret and the real identity stay out of the shell history. Shared is built before the API, because the command runs from `dist/`, where `@wegweiser/shared` resolves to its own `dist/`:

    ```bash
    pnpm --filter @wegweiser/shared build
    pnpm --filter @wegweiser/api build
    DATABASE_URL='<direct URL>' APP_ORIGIN=https://beirat.weg-ths.de AUTH_SECRET="$(openssl rand -base64 32)" WEG_ADDRESS='Musterstraße 1, 12345 Musterstadt' WEG_CONTACT_EMAIL=beirat@example.org pnpm --filter @wegweiser/api run admin:invite-first -- --name '<name>' --email '<address>'
    ```

  - He opens the printed link, sets up a passkey and then a second method. The people page shows him as `Aktiv` with the roles Admin and Beirat.

## Out of scope for 1b

- Audit entries for role changes, notifications and the mail provider (#48): 1c. Until then, no mail goes out in production.
- Projects, the per-project rights tables and the UI for project rights: stage 2, on the rules from Task 1.
- Content with the "without HV" flag: stage 4, with `visibility: 'board_only'`.
- Showing or hiding amounts: from stage 2 on, with `amounts.read`.
- Deleting or anonymizing people under the GDPR: with the audit history.
- Self-service features: password reset by e-mail, changing one's own name or e-mail address, magic-link sign-in.
- Showing TOTP backup codes, impersonation, a passkey as second factor after a password, and passkeys across domains (Related Origin Requests).
- The public site `weg-ths.de`.
