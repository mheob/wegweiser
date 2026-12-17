# Testing and Storybook

Read this before you add or change a route, a component, a user flow or a test setup. Alex wants all test layers from the start.

## Layers

- Every API route has Vitest tests in `apps/api/test/` that boot the NestJS app with the Nest testing module (`createTestApp` from `#test/test-app`) against PGlite, Postgres in process. A global setup migrates one database per run and `createTestDb` (`#test/test-db`) loads a copy for each test, so tests never share data and never run the migrations themselves; only `migrate.test.ts` migrates from scratch (`createMigratedTestDb`).
- Every UI component has a Storybook story with a `play` function. Its axe check runs in light and dark.
- Every user flow has a Playwright test in `e2e/tests/`, including axe in light and dark. It runs against the Docker image with its own Postgres.
- Web logic has Vitest unit tests via `ng test` (`*.spec.ts` next to the code).

## Commands

Run them from the repository root. On a fresh checkout run `pnpm run gen` first: the API tests import the generated `apps/api/src/version.ts`.

- API, shared, tools and scripts: `pnpm test` (`vp test`, watch mode) or `vp test run`. One file: `vp test run apps/api/test/health.test.ts`.
- Web unit tests: `pnpm --filter @wegweiser/web test`.
- Stories: `pnpm --filter @wegweiser/web run test:stories` runs every story in headless Chromium in three Vitest projects: light and dark in German, and light in English (`stories-light-de`, `stories-dark-de`, `stories-light-en`; contrast does not depend on the language, layout does). `pnpm --filter @wegweiser/web run storybook` shows them on <http://localhost:6006>. Add `--coverage` to write `apps/web/coverage/stories/lcov.info`, which CI sends to SonarQube Cloud (the stories are the tests of the components). Install Chromium once per Playwright version: `pnpm --filter @wegweiser/web exec playwright install chromium`.
- End-to-end: `pnpm --filter @wegweiser/e2e run test:e2e`. It needs Docker, the ports 5432 and 8080 free, and `@wegweiser/shared` built (`pnpm --filter @wegweiser/shared build`; `pnpm run build` does it too). Playwright runs `docker compose up --build` and stops the stack at the end; `docker compose down -v` removes it.
  - Run `docker compose down -v` before every local re-run. Postgres keeps its volume when the stack stops, and the project `setup` refuses to invite the first admin a second time.
  - The project `setup` invites the first admin with the operator's command and saves the signed-in state to `e2e/.auth/admin.json` (`ADMIN_STATE` in `e2e/support/stack.ts`, git-ignored); `desktop` and `phone` start every test from it. The project `last-admin` runs last, because it takes the admin role from the first admin for a moment.
  - A signed-out test, and every `@smoke` test, uses `test.use({ storageState: SIGNED_OUT })`: against a deployed app there is no setup and no saved state. A test with another person opens a context of its own with `newPersonContext` or `newPersonRequest` (`e2e/support/fixtures.ts`): signed out, with a client address of its own for the rate limits.
  - Passkeys use Chromium's virtual WebAuthn authenticator through the DevTools protocol (`addVirtualAuthenticator` in `e2e/support/virtual-authenticator.ts`), so every project runs Chromium. Add it to the page before the page uses WebAuthn, one per page.
  - The artifacts of a failed test (traces, `error-context.md`, screenshots) hold test invitation links, authenticator secrets and cookies of the throwaway stack only. So the full suite never runs against a real deployment; only `@smoke` does, signed out.
- Against a deployed app: `BASE_URL=<url> pnpm --filter @wegweiser/e2e run test:e2e --grep @smoke`; with `BASE_URL` nothing is started locally. With `EXPECTED_VERSION=<version>` the health test also checks the version the app reports.
- Everything: `pnpm run ci` runs what the CI jobs run (the pull-request-only and network checks stay in the CI `check` job).

## Deploy checks

- Tests tagged `@smoke` are read-only and leave no settings behind. After each deploy they run end to end against the deployed app; CI runs them against the Docker image with the rest of the suite.

## Storybook

- `.storybook/preview.ts` loads the translator of the project language, stores it in `localStorage['wg.settings']` and starts every story's `I18n` in it, so a page that reads the catalog renders in German or English. A `play` function that looks for a catalog text imports `t` from `#storybook/translate` and asserts `t('some.key')`, never a literal; a text that is not in the catalog yet stays a literal until its page is migrated.
- Storybook runs as its own Vercel project behind Vercel Authentication, so only Alex can open it.
- Its workflow refuses to deploy while that protection is off: `scripts/check-storybook-protection.ts` expects `401`, or a `302` that redirects to `vercel.com` (the sign-in), from an anonymous request, before and after each deploy. Never remove that guard: the repository is public, so the code is visible to everyone.
- When every story fails at once after a change to `packages/shared` or to the Storybook config, Storybook's dependency cache is stale. Delete `apps/web/node_modules/.cache/storybook` and run the stories again.
