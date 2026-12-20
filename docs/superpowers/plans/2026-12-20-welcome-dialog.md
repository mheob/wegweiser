# Welcome Dialog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A short welcome dialog shown once to each person after the first sign-in, skippable, can be opened again from the help overview, with "seen" stored per person on the server.

**Architecture:** The person row gets `introduction_version` (0 until they finish or skip); `GET /api/me` returns it and `PUT /api/me/introduction` records the current version, a constant in `packages/shared`, which a later tour (#127) raises. The steps are a typed registry in `packages/shared/src/help/introduction.ts` with message keys in a new `welcome` namespace, in the same style as the guide registry. The shell shows the dialog from a root service that decides when (unseen version, or reopened); the dialog component is loaded with `@defer`, so its code stays out of the initial bundle.

**Tech Stack:** What exists: NestJS, Drizzle migration, `packages/shared` (zod/mini), Angular signals, `wg-dialog`, Storybook, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-19-help-area-design.md` (part 5). Issue: #126, epic #121. Builds on the help area (#122, merged).

## Global Constraints

- **Binding docs:** `docs/agents/ui.md`, `i18n.md`, `testing.md`, `security.md`, `help.md`. German is the source, du for everyone, no "Sie", tokens and `wg-*` classes only, 44 px targets, keyboard, visible focus, light and dark, large text, narrow screens.
- **Three to five steps**, one sentence and one image each; an icon tile (`wg-tile`) until the screenshots of #123 exist (the step then carries `screenshot: undefined`). Admins get one step more.
- **Version, not flag:** the stored number is the introduction version the person finished or skipped; `INTRODUCTION_VERSION` starts at `1`. The route accepts only the current version and only for the signed-in person (the id comes from the session).
- **Never on the sign-in, invitation, setup or signed-out help pages**, only inside the shell.
- **Bundle:** the initial bundle is already over the warning limit (#108). The dialog component is deferred; its German texts are bundled, so measure the build before and after and stop and ask Alex if the initial bundle grows by more than 2 kB.
- **Invented data only**; Conventional Commits through the `commit-and-pr` skill; a changeset (minor, api and web); test imports from `vite-plus/test`; `pnpm run ci` before the pull request.
- **Out of scope:** screenshots (#123), the guided tour (#127), the info-i hint (#125).

## Review Focus

1. The dialog comes back after "Fertig", "Überspringen" or Escape (recording failed, or the person was not reloaded). → Tasks 3, 4, 5.
2. Recording fails (no connection, 5xx): the dialog must still close and never trap the person, and must not claim success. → Task 3.
3. The route accepts another version, another person's id or an unfinished setup. → Task 1.
4. Reopening from the help overview changes what is stored, or a person who already saw it is asked again on reload. → Tasks 3, 5.
5. A narrow screen or the large text hides "Weiter" or "Überspringen"; focus leaves the dialog or is lost after closing. → Tasks 4, 5.
6. An existing test or helper that ends on the overview is now blocked by a modal (the shared admin, every invited person). → Task 5.

## File structure

New: `apps/api/drizzle/0003_introduction.sql` (generated), `packages/shared/src/help/introduction.ts`, `messages/{de,en}/welcome.ts`, `apps/web/src/app/introduction/{introduction-api,introduction,welcome-dialog}.ts` with spec, template, css and stories, `e2e/tests/introduction.spec.ts`, `.changeset/welcome-dialog.md`. Changed: `apps/api/src/db/{auth-tables,users-repository,sign-in-methods}.ts`, `apps/api/src/auth/me.controller.ts`, `packages/shared/src/{api,auth-api,index}.ts`, the message indexes, `apps/web/src/app/shell/{shell.ts,shell.html}`, `help-overview-page.{ts,html}`, `auth/testing/example-people.ts`, `e2e/support/people.ts`, `docs/agents/help.md`.

---

### Task 1: Server: column, `GET /api/me`, `PUT /api/me/introduction`

**Files:** modify the files named above for the API; test `apps/api/test/me.test.ts`, `apps/api/test/migrate.test.ts` if it lists columns.

**Interfaces:**
- `INTRODUCTION_VERSION = 1` and `setIntroductionRequestSchema = object({ version: literal(INTRODUCTION_VERSION) })` (type `SetIntroductionRequest`) in `packages/shared`; `API_PATHS.meIntroduction = '/api/me/introduction'`; `meResponseSchema` gains `introductionVersion: number().check(int(), minimum(0))`.
- `users.introductionVersion` (`integer`, not null, default 0, check `>= 0`); `UsersRepository.setIntroductionVersion(userId: string, version: number): Promise<void>` updates only when the stored value is lower, so an old request never lowers it; `PrincipalData` carries `introductionVersion`.

- [ ] **Step 1: Failing tests in `me.test.ts`.** `GET /api/me` returns `introductionVersion: 0` for a new person (extend the existing strict-equal body). `PUT /api/me/introduction` with `{ version: 1 }` answers 204 and the next `GET /api/me` says `1`; a second call keeps `1`. Refused: no session 401; a person with an incomplete setup 403 `setup_required`; `{ version: 2 }`, `{ version: 0 }`, and `{}`: 400 `invalid_request`; a body with an extra `userId` of another person changes only the caller's row; another origin 403. Run `vp test run apps/api/test/me.test.ts`; expect failures.
- [ ] **Step 2: Implement** the column and constraint, the migration (`pnpm --filter @wegweiser/api run db:generate`, then check the SQL like `0002_locale.sql`), the repository method, `loadPrincipalData`, the response field and the route. The route is not `@AllowDuringSetup`, and it never reads an id from the body.
- [ ] **Step 3:** run the API tests and `pnpm --filter @wegweiser/shared test`; expect pass.
- [ ] **Step 4: Commit** `feat(api): record the seen introduction per person`.

### Task 2: Step registry and texts

**Files:** create `packages/shared/src/help/introduction.ts`, `messages/{de,en}/welcome.ts`; modify the message indexes and `index.ts`; test `packages/shared/test/introduction.test.ts`.

**Interfaces:**
- `IntroStep = { id: 'purpose' | 'navigation' | 'help' | 'settings' | 'invite'; icon: IconName-compatible string; permission?: AppPermission; guide?: GuideId; screenshot?: string }`; `INTRODUCTION_STEPS: readonly IntroStep[]` in this order, `invite` with `permission: 'users.manage'` and `guide: 'admin-invite'`, `help` with no guide, `settings` with `guide: 'settings-appearance'`.
- `introductionSteps(permissions: readonly AppPermission[]): readonly IntroStep[]` returns the steps the person may see, in order.
- `introStepKeys(step): MessageKey[]` returns `welcome.step.<id>.title`, `.text` and `.alt` only if `screenshot` is set; plus the fixed keys `welcome.title`, `welcome.progress` (`Schritt {current} von {total}`), `welcome.next`, `welcome.back`, `welcome.skip`, `welcome.done`, `welcome.guideLink`.

- [ ] **Step 1: Failing tests.** Without permissions the list is `purpose`, `navigation`, `help`, `settings`; with `users.manage` it ends with `invite`; never fewer than three or more than five steps for any permission set; every `guide` exists in `GUIDES`; every derived key exists in the German and the English catalog and no `welcome.*` key is orphaned; `welcome.progress` formats "Schritt 2 von 4" with both values.
- [ ] **Step 2: Implement** the registry, the keys and the `welcome` namespace in German and English (one sentence per step, du, no jargon, the words of the real buttons and links; the navigation step names both the sidebar and the tab bar; the help step names the top bar link "Hilfe" and the contact; the settings step names text size, theme and language).
- [ ] **Step 3:** run the shared tests and both language guards; expect pass.
- [ ] **Step 4: Commit** `feat(shared): add the introduction steps and texts`.

### Task 3: Web state: API client and service

**Files:** create `apps/web/src/app/introduction/introduction-api.ts`, `introduction.ts`, `testing/stub-introduction-api.ts`; modify `auth/testing/example-people.ts` (both people get `introductionVersion: INTRODUCTION_VERSION`, so existing stories stay quiet); test `introduction.spec.ts`.

**Interfaces:**
- `IntroductionApi.record(): Promise<boolean>`: `PUT` with `{ version: INTRODUCTION_VERSION }`; `true` only for 204, `false` for every failure (as `LocaleApi.save`).
- `Introduction` (root service): `visible: Signal<boolean>`; `steps: Signal<readonly IntroStep[]>` from the person's permissions; `reopen(): void`; `close(): Promise<void>`.

- [ ] **Step 1: Failing specs.** `visible` is true for a signed-in person with a complete setup and `introductionVersion` below the current one; false when equal, when signed out and when the setup is incomplete. `close()` after the automatic showing calls `record`, refreshes the session and `visible` turns false. When `record` returns `false`: `visible` still turns false for this visit and the session is not refreshed (nothing is claimed). `reopen()` makes `visible` true for a person who has seen it; its `close()` calls no `record`. A second `close()` while one runs records once.
- [ ] **Step 2: Implement** the service over `SessionStore`: `visible = reopened() || (unseen() && !dismissed())`; `close()` records only when `unseen()` and not `reopened()`.
- [ ] **Step 3:** `pnpm --filter @wegweiser/web test`; expect pass.
- [ ] **Step 4: Commit** `feat(web): add the introduction state`.

### Task 4: Dialog, shell and help link

**Files:** create `apps/web/src/app/introduction/welcome-dialog.{ts,html,css}` and `welcome-dialog.stories.ts`; modify `shell.ts`, `shell.html`, `help-overview-page.{ts,html}`, `shell.stories.ts`, `help-overview-page.stories.ts`, `docs/agents/help.md`.

**Interfaces:**
- `WelcomeDialog` (`app-welcome-dialog`): input `steps: readonly IntroStep[]`; output `closed`. A modal `<dialog class="wg-dialog">` opened with `showModal()` after the first render, as `PersonDialogComponent`; one step at a time with its tile, title and sentence; the progress line from `welcome.progress`; "Weiter" (primary, "Fertig" on the last step), "Zurück" (from step 2) and "Überspringen" (not on the last step); a step with a `guide` shows the link `welcome.guideLink` to `/hilfe/<guide>` that closes the dialog first. Escape, "Fertig" and "Überspringen" all emit `closed` once.
- Shell: `@defer (when intro.visible()) { <app-welcome-dialog [steps]="intro.steps()" (closed)="intro.close()" /> }`; after an automatic close, focus moves to `main` (the dialog had no opener); after a reopen, to the link that opened it (native behavior). Help overview: a link-button "Einführung ansehen" in the introduction card above the contact block that calls `intro.reopen()`; shown only to people inside the app (`access.member()`).

- [ ] **Step 1: Failing stories** (`play` functions, asserting texts through `t`): the dialog shows step 1 of N with "Zurück" absent; "Weiter" advances and the progress text follows; the last step shows "Fertig" and no "Überspringen"; Escape emits `closed` once; Tab and Shift+Tab stay inside the dialog; admin story has five steps with the invite step, board story four; story with `largeText` on and a narrow viewport (`mobile1`) keeps all three buttons reachable and at least 44 px high; axe runs in the light and dark projects. Shell story: unseen person sees the dialog and focus lands in it; seen person does not. Help overview story: "Einführung ansehen" is present signed in and absent signed out. Run `pnpm --filter @wegweiser/web run test:stories`; expect failures.
- [ ] **Step 2: Implement** the component, the shell wiring and the help link; no new CSS tokens, layout of the step with the existing `wg-tile`, `wg-dialog` and button classes; the dialog body scrolls when the text is long, the buttons stay visible.
- [ ] **Step 3:** run the stories and the web unit tests; expect pass. Build the app and compare the initial bundle size with the figure from before the task (note both in the pull request).
- [ ] **Step 4:** add to `docs/agents/help.md`: a feature that changes the navigation, the help or the settings updates the step texts of the welcome dialog in the same pull request; `INTRODUCTION_VERSION` is raised only for a substantially changed introduction, because everyone then sees it again.
- [ ] **Step 5: Commit** `feat(web): add the welcome dialog`.

### Task 5: End-to-end, helpers, changeset

**Files:** create `e2e/tests/introduction.spec.ts`, `.changeset/welcome-dialog.md`; modify `e2e/support/people.ts` and every spec that ends a setup on the overview.

**Interfaces:** `dismissIntroduction(page: Page): Promise<void>` in `e2e/support/people.ts`: expects the dialog "Willkommen" to be visible, clicks "Überspringen", expects it gone. `setUpPasskey(page)` calls it before it returns; the specs that finish the setup by hand (`Später`) call it after the overview heading.

- [ ] **Step 1: Failing Playwright tests** in `introduction.spec.ts`: an invited person (passkey) sees the dialog once after the setup, with axe clean in light and dark; "Überspringen" closes it and focus is in `main`; a reload shows no dialog; a second browser context that signs in with password and code (setup as in `password-totp.spec.ts`) shows none, and `GET /api/me` says `introductionVersion` is 1; an admin sees the invite step, a board person does not; "Einführung ansehen" on `/hilfe` reopens it, closing it leaves `introductionVersion` unchanged; Escape records like "Überspringen"; a phone viewport with the large text keeps the buttons in view. Run after Step 2's helper change: `docker compose down -v` first, then `pnpm --filter @wegweiser/e2e run test:e2e --grep introduction`; write them first, they pass once Tasks 1 to 4 are in.
- [ ] **Step 2:** add `dismissIntroduction`, call it from `setUpPasskey` (this also clears the shared admin's saved state in `auth.setup.ts`) and from every other spec that ends a setup on the overview (find them with `rg "Später" e2e/tests`). The introduction spec opts out with its own flow.
- [ ] **Step 3:** changeset `.changeset/welcome-dialog.md` (`@wegweiser/api` and `@wegweiser/web` minor): "Welcome new people with a short introduction after their first sign-in, which can be opened again from the help". Run `pnpm run ci` and the full e2e suite; expect pass.
- [ ] **Step 4:** open the pull request with `Closes #126` and `Part of #121`; mention that existing people (the first admin) see the dialog once after the deploy.
- [ ] **Step 5: Commit** `test(e2e): cover the welcome dialog`.
