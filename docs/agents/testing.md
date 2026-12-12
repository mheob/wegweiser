# Testing and Storybook

Read this before you add or change a route, a component, a user flow or a test setup. Alex wants all test layers from the start.

## Layers

- Every API route has Vitest tests that boot the NestJS module and run against a real Postgres (the plan picks how).
- Every UI component has a Storybook story with a `play` function. Its axe check runs in light and dark.
- Every user flow has a Playwright test, including axe in light and dark.
- Web logic has Vitest unit tests via `ng test`.

## Commands and deploy checks

- `pnpm run ci` runs what the CI test jobs run (the PR-only and network checks stay in the CI `check` job).
- After each deploy, the Playwright tests tagged `@smoke` run end to end against the deployed app. CI also runs them against the Docker image.

## Storybook

- Storybook runs as its own Vercel project behind Vercel Authentication, so only Alex can open it.
- Its workflow refuses to deploy while that protection is off. Never remove that guard: the repository is public, so the code is visible to everyone.
