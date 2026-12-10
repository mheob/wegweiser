# Testing and Storybook

Read this before you add or change a route, a component, a user flow or a test setup. Alex wants all test layers from the start.

## Layers

- Every API route has Vitest tests running in workerd.
- Every UI component has a Storybook story with a `play` function. Its axe check runs in light and dark.
- Every user flow has a Playwright test, including axe in light and dark.
- Web logic has Vitest unit tests via `ng test`.

## Commands and deploy checks

- `pnpm run ci` runs what the CI test jobs run (the PR-only and network checks stay in the CI `check` job).
- After each deploy, the Playwright tests tagged `@smoke` run end to end against the deployed app.

## Storybook

- Storybook runs as its own Worker `wegweiser-storybook` behind Cloudflare Access (one-time PIN to listed e-mail addresses).
- Its workflow refuses to deploy while Access is off. Never remove that guard: the repository is public, so the code is visible to everyone.
