# Testing and Storybook

Read this before you add or change a route, a component, a user flow or a test setup. Alex wants all test layers from the start.

## Layers

- Every API route has Vitest tests in `apps/api/test/` that boot the NestJS app with the Nest testing module (`createTestApp` from `#test/test-app`) against PGlite, Postgres in process. A global setup migrates one database per run and `createTestDb` (`#test/test-db`) loads a copy for each test, so tests never share data and never run the migrations themselves; only `migrate.test.ts` migrates from scratch (`createMigratedTestDb`).
- API tests run as the role `wegweiser_app`, like the app in production. `asOwner` (`#test/db-roles`) is only for setup that the app itself may not do.
- Code that depends on the time gets it from the injected `CLOCK`; tests set a fixed one and never wait. Mail goes through the port `MAIL_SENDER`; tests inject a sender that records or fails, and never reach a mail service.
- Every UI component has a Storybook story with a `play` function. Its axe check runs in light and dark.
- Every user flow has a Playwright test in `e2e/tests/`, including axe in light and dark. It runs against the Docker image with its own Postgres.
- Web logic has Vitest unit tests via `ng test` (`*.spec.ts` next to the code).
- Texts have two guards, a catalog check and a literal-text check (see Language guards).

## Commands

Run them from the repository root. On a fresh checkout run `pnpm run gen` first: the API tests import the generated `apps/api/src/version.ts`.

- API, shared, tools and scripts: `pnpm test` (`vp test`, watch mode) or `vp test run`. One file: `vp test run apps/api/test/health.test.ts`.
- Web unit tests: `pnpm --filter @wegweiser/web test`. They run with `isolate: true` (the `test` target in `apps/web/angular.json`): the translator cache is module-level state, so a spec must not see the language another spec loaded.
- Stories: `pnpm --filter @wegweiser/web run test:stories` runs every story in headless Chromium in three Vitest projects: light and dark in German, and light in English (`stories-light-de`, `stories-dark-de`, `stories-light-en`; contrast does not depend on the language, layout does). `pnpm --filter @wegweiser/web run storybook` shows them on <http://localhost:6006>. Add `--coverage` to write `apps/web/coverage/stories/lcov.info`, which CI sends to SonarQube Cloud (the stories are the tests of the components). Install Chromium once per Playwright version: `pnpm --filter @wegweiser/web exec playwright install chromium`.
- End-to-end: `pnpm --filter @wegweiser/e2e run test:e2e`. It needs Docker, the ports 5432 and 8080 free, and `@wegweiser/shared` built (`pnpm --filter @wegweiser/shared build`; `pnpm run build` does it too). Playwright runs `docker compose up --build` and stops the stack at the end; `docker compose down -v` removes it.
  - Run `docker compose down -v` before every local re-run. Postgres keeps its volume when the stack stops, and the project `setup` refuses to invite the first admin a second time.
  - The project `setup` invites the first admin with the operator's command and saves the signed-in state to `e2e/.auth/admin.json` (`ADMIN_STATE` in `e2e/support/stack.ts`, git-ignored); `desktop` and `phone` start every test from it. The project `last-admin` runs last, because it takes the admin role from the first admin for a moment.
  - A signed-out test, and every `@smoke` test, uses `test.use({ storageState: SIGNED_OUT })`: against a deployed app there is no setup and no saved state. A test with another person opens a context of its own with `newPersonContext` or `newPersonRequest` (`e2e/support/fixtures.ts`): signed out, with a client address of its own for the rate limits.
  - Passkeys use Chromium's virtual WebAuthn authenticator through the DevTools protocol (`addVirtualAuthenticator` in `e2e/support/virtual-authenticator.ts`), so every project runs Chromium. Add it to the page before the page uses WebAuthn, one per page.
  - On a phone the only sign-out is the button on the settings page, so `signOut` (`e2e/support/people.ts`) goes there first. A test never signs out the shared admin: the tests beside it use that session.
  - The artifacts of a failed test (traces, `error-context.md`, screenshots) hold test invitation links, authenticator secrets and cookies of the throwaway stack only. So the full suite never runs against a real deployment; only `@smoke` does, signed out.
- Help screenshots: `pnpm --filter @wegweiser/e2e run screenshots` compares the images of the help guides (`apps/web/public/help/<language>/`) with the app; `screenshots:update` writes them again. It needs Docker and a built `@wegweiser/shared`. The Playwright project `screenshots` (`e2e/screenshots/`) exists only when `scripts/screenshots.sh` runs it: the script starts a Compose project of its own (`wegweiser-screenshots`, a fresh database, removed at the end) and the browser in the pinned Playwright container, always as `linux/amd64` (slow on a Mac with Apple silicon, but the same pixels as CI). The tests run on your machine and reach the app through `exposeNetwork`. `e2e/screenshots/shots.ts` lists one shot per guide step with a `screenshot`; the spec fails on a step without a shot and on a shot without a step. A page with a date the server sets or a secret gets a `mask`. The CI job `screenshots` compares; when it fails, start the workflow "Renew screenshots" with the pull request's branch, or run `screenshots:update` and commit the images. The image's version and digest in `scripts/screenshots.sh` follow `@playwright/test`; the script fails when they do not.
- Against a deployed app: `BASE_URL=<url> pnpm --filter @wegweiser/e2e run test:e2e --grep @smoke`; with `BASE_URL` nothing is started locally. With `EXPECTED_VERSION=<version>` the health test also checks the version the app reports.
- Everything: `pnpm run ci` runs what the CI jobs run (the pull-request-only and network checks stay in the CI `check` job).

## Language guards

Visible text is a message key (`docs/agents/i18n.md`). Two tests keep it so, and two browser runs check the languages:

- **Catalog guard** (`packages/shared/test/messages.test.ts`): every language has exactly the keys of German, every message parses and formats on every `select` and `plural` branch, and the arguments and their types match German, and no German message uses the formal address or a `form` argument. Keys start with their file name.
- **Literal-text guard** (`tools/test/no-literal-text.test.ts`, detector in `tools/test/support/literal-text.ts`): no template and no code may hold German or a text a person reads. There is no allow-list: every visible text is a key. The only exempt paths are the fixed ones of `isExempt` (the catalog, `*.spec.ts`, `*.stories.ts`, `testing/` folders, `apps/api/src/cli/`, `apps/api/src/config.ts`) and `TEMPLATE_EXEMPT` (the wordmark). What it catches. Templates: any text with a letter, the fixed parts around interpolations, a static `aria-label`, `aria-description`, `aria-placeholder`, `aria-roledescription`, `aria-valuetext`, `alt`, `label`, `placeholder` or `title` with a letter (also as a binding with interpolation), a static `value` that reads as text, and a string literal in a binding or interpolation that has German or starts with a capital (`{{ ok ? 'Fertig' : 'Offen' }}`). Code: a string that has an umlaut or an ß, or two words with a German function word, and a capitalized literal that is the value of a text key (`label`, `title`, ...) or what a function returns. Limits: German in one or two words without an umlaut and without a function word (`Abmelden`), text under other keys (`name`, `message`), in a variable, a fallback or an argument, and lowercase text, pass in code; the full list of limits is in the comment of `codeFindings` and `looksGerman`. Review the diff by eye too.
- **Stories** run in three Vitest projects (see Commands: `stories-light-de`, `stories-dark-de`, `stories-light-en`). `e2e/tests/language.spec.ts` covers the language end to end: a person changing the language in the settings (no reload, `GET /api/me` says `en`), the switch on the sign-in, invitation and setup pages, an English, a French and a German-with-stored-language browser, an invitation in English, an unknown stored language falling back to German, and axe in light and dark. Its English expectations are literal on purpose, so they fail when a page shows German. The e2e projects pin the browser language to `de-DE` (`playwright.config.ts`), because English is offered and an English browser would pick it: a test for another browser language sets `locale` itself. A test that changes the language of the shared admin would break the German tests that run beside it, so it uses a person of its own.

## Deploy checks

- Tests tagged `@smoke` are read-only and leave no settings behind. After each deploy they run end to end against the deployed app; CI runs them against the Docker image with the rest of the suite.

## Storybook

- `.storybook/preview.ts` loads the translator of the project language, stores it in `localStorage['wg.settings']` and starts every story's `I18n` in it, so a page renders in German or English. A `play` function that looks for a text from the catalog imports `t` from `#storybook/translate` and asserts `t('some.key')`, never a literal, so the same story passes in every language project.
- A story for a narrow screen sets `globals: { viewport: { isRotated: false, value: 'mobile1' } }` (320 × 568). The Vitest addon resizes the page to it; without it a story runs at 1200 × 900.
- A story that changes `<html>` (the text size, for example) undoes it in the cleanup its `beforeEach` returns.
- Storybook runs as its own Vercel project behind Vercel Authentication, so only Alex can open it.
- Its workflow refuses to deploy while that protection is off: `scripts/check-storybook-protection.ts` expects `401`, or a `302` that redirects to `vercel.com` (the sign-in), from an anonymous request, before and after each deploy. Never remove that guard: the repository is public, so the code is visible to everyone.
- When every story fails at once after a change to `packages/shared` or to the Storybook config, Storybook's dependency cache is stale. Delete `apps/web/node_modules/.cache/storybook` and run the stories again.
