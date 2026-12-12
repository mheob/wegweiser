# Stage 1a: Skeleton, Design System and Test Pyramid – Implementation Plan

> **Outdated (2026-12-12):** Alex moved the stack to Vercel, NestJS, Postgres at Neon and Vercel Blob, with a Docker image built in CI (design spec, section 5). Everything here about Cloudflare, Hono, D1, R2, Wrangler, workerd and Cloudflare Access no longer applies. Do not implement this plan; it is rewritten under the stage 1a issue first.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployable WEGweiser skeleton on Cloudflare (Angular SPA plus Hono API in one Worker, design system wired in, theme and text size switchable) with all four test layers running locally and in CI from the start.

**Architecture:** The pnpm workspace from plan 0 (stage 0), extended with the apps. `apps/api` is a Hono Worker. It answers `/api/*` and serves the Angular build from `apps/web` as Workers Static Assets with SPA fallback, so everything runs on one origin and there is no CORS. `packages/shared` holds Zod schemas and types used by both sides. The web app calls the API through Hono's typed RPC client `hc<AppType>`. Database access goes through Drizzle on D1, and only code under `apps/api/src/db/` touches it (portability to an EU host, spec §12.10).

**Tech Stack:**
- Runtime and language: Node 26 (as in plan 0), pnpm workspace with a strict catalog, TypeScript in strict mode everywhere.
- Frontend: Angular (current stable, at least 21: standalone, zoneless, signals, CSS, no SSR).
- API: Hono 4, Zod, Drizzle ORM with drizzle-kit for D1, Wrangler 4.
- Unit tests: Vitest 4.1.x, one version for the whole workspace. API tests run in workerd via the Cloudflare Vitest integration. Web unit tests use the Angular unit-test builder (Vitest, jsdom).
- Component tests: Storybook 10 with `@storybook/angular-vite`, `@storybook/addon-a11y` and `@storybook/addon-vitest` (Vitest browser mode, Playwright Chromium).
- End-to-end tests: `@playwright/test` with `@axe-core/playwright`.
- Lint and formatting: the toolchain from plan 0 (`vp check`: oxlint and oxfmt; if the plan 0 spike falls back, oxlint and oxfmt without the Vite+ wrapper and classic Vitest), Angular template and component rules through `angular-eslint`, run via oxlint `jsPlugins` or plain ESLint as the decision record says, and Stylelint for CSS.
- Tooling: `@resvg/resvg-js` for app icons.
- CI and repository tooling: GitHub Actions, Changesets, Renovate and the other tools from plan 0.

**Spec:** `docs/superpowers/specs/2026-12-01-wegweiser-design.md`

**Depends on:** plan 0 (`2026-12-05-stage-0-repository-foundation.md`) is merged first. It provides the workspace, quality gate, hooks, Commitlint, Changesets, CI base, Renovate, CODEOWNERS and the repository ruleset, and its Task 3 records how Angular and Vite+ fit together. Where this plan says "decision record", it means `docs/superpowers/decisions/2026-12-05-angular-with-vite-plus.md`.

**Place in stage 1:** Stage 1 (Fundament) is split into three plans so the test setup is proven before the security-critical work. This is plan 1a.
- **1a (this plan):** skeleton, design system and tests.
- **1b:** sign-in, invitation and roles. It covers Better Auth with passkeys, TOTP and SSO, admin invitation and reset, the role and rights model, a CSP, and the custom domain `beirat.weg-ths.de`.
- **1c:** history, notifications and scheduling. It covers the append-only audit log, e-mail notifications (immediate, daily, off), Cron Triggers and the EU mail provider.

Comments and attachments with retention periods move to stage 2, where tasks give them a parent.

## Prerequisites (Alex, before Task 9)

Plan 0 is done, including the repository settings and the ruleset. Tasks 1–8 run entirely locally. Task 9 needs these steps, which only Alex can do:

1. **Cloudflare account and DPA.** Create the account, accept the Data Processing Addendum in the dashboard, and confirm the gate in spec §12.10.
2. **D1 database.** Create it with the EU jurisdiction, which cannot be changed later: `pnpm exec wrangler d1 create wegweiser --jurisdiction eu`. Give the printed `database_id` to the implementer.
3. **Public content check.** Already done for the repository history: commits use the GitHub noreply address, and the docs contain no local paths or surname. Still open before the first push of logos in Task 3: may the WEG and WEGweiser logos be public?
4. **Where the WEG identity lives.** `WEG_IDENTITY` (street address, contact e-mail, logo alt text) holds example values in 1a. Decide before the first deploy whether the real values go into a committed constant (the address is public on the public website anyway) or into Worker variables.
5. **Deploy secrets.** Create a Cloudflare API token with the permissions "Workers Scripts: Edit" and "D1: Edit". Store it as the GitHub secret `CLOUDFLARE_API_TOKEN`, and the account ID as `CLOUDFLARE_ACCOUNT_ID`.
6. **Cloudflare Zero Trust for the Storybook.**
   - In the dashboard, open Zero Trust, choose a team name and the Free plan (up to 50 users). Cloudflare asks for payment details even on the Free plan, but charges nothing.
   - In Task 9 Step 5, once the placeholder Worker `wegweiser-storybook` exists, open Settings → Domains & Routes and choose "Enable Cloudflare Access" for its `workers.dev` URL ([Cloudflare docs](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)).
   - Under "Manage Cloudflare Access", list the e-mail addresses that may sign in. They receive a one-time PIN by e-mail.

## Global Constraints

- Code, comments, commit messages and repository docs are English. Every user-facing text is German, clear and factual, with no emojis. Texts in this plan avoid the forms of address (du or Sie) altogether, because the role-dependent address arrives in 1b.
- **Colors and sizes:** Colors, type sizes, spacing and radii come only from tokens (`var(--…)`). Component CSS under `apps/web/src/app/` contains no hex values and no `px` units, which Stylelint enforces (Task 3). A missing value becomes a token in `apps/web/src/design/app-tokens.css` first.
- **Components:** Use the `wg-*` classes from `bundle.css` before writing your own CSS.
- **Theme and text size:**
  - `data-theme="light|dark"` sits on `<html>` and follows the system by default. `tokens.css` has no `prefers-color-scheme` rule, so the app sets the attribute itself.
  - `data-textsize="large"` sets 20 px text instead of 17 px.
- **Spelling:** German UI texts and docs pass `pnpm cspell`. A new legitimate word goes into `.cspell.json` and `codebook.toml` via `pnpm cspell:sync`; typos are fixed, never ignored.
- **Fonts and external services:** EB Garamond and Lato are self-hosted. No request goes to any host other than the app's own origin (no Google Fonts or CDNs).
- **Wordmark:** Markup exactly `<span class="wg-wordmark">WEG<em class="wg-wordmark__weiser">weiser</em></span>`, never smaller than 1.375 rem.
- **Logos:**
  - The WEG logo (sender) appears on the sign-in page and in the footer: the light file in light mode, the dark file in dark mode, minimum width 240 px.
  - Logo files are never redrawn, cropped or recolored.
  - The favicon and app icons are generated from the app icon SVG in sizes 32, 180, 192 and 512 px.
- **Accessibility:**
  - Text contrast at least 4.5:1, UI elements at least 3:1, checked in light and dark.
  - Status always shows icon and word.
  - Controls are at least 44 px high.
  - Focus is always visible, and everything works by keyboard.
- **Data access:** Only `apps/api/src/db/` imports Drizzle or touches `D1Database`. Cloudflare-specific APIs stay in `apps/api/src/index.ts` and `apps/api/src/env.ts`.
- **Public repository:**
  - The code is public. The Storybook sits behind Cloudflare Access, and its workflow refuses to deploy when the Storybook URL answers without sign-in (Task 9).
  - Secrets never enter the repository; local values live in `.dev.vars`, which is ignored.
  - Fixtures, stories and tests use only invented example data: no real names of owners, residents or HV staff, no real amounts.
  - Workflows declare minimal `permissions`, pin actions by commit SHA, never use `pull_request_target`, and deploy only on `push` to `main` with `if: github.repository_owner == '<owner>'`.
- **Pull requests only:** `main` accepts no direct pushes. All of this plan is implemented on the branch `feat/stage-1a-skeleton` and merged by one pull request (or several, split along task boundaries). Commit messages follow Conventional Commits.
- **Working rules:** Test first. Small commits in Conventional Commits format, checked by the hooks and CI from plan 0. Trailers follow the repository's contributing guide.
- **Dependency versions:** Every external dependency is `"catalog:"`; versions live in `pnpm-workspace.yaml` (newest stable, see plan 0). After every install, `pnpm why vitest` must show exactly one Vitest version.

## Review Focus

1. **No light flash on dark systems.** A first visit on a system set to dark shows dark from the first paint (inline boot script, Task 4). Playwright checks this in Task 8.
2. **Blocked browser storage.** In private mode or with storage blocked, settings fall back to the defaults and nothing throws. Covered by a unit test in Task 6.
3. **Unknown API paths.** An unknown `/api/...` path returns a JSON 404 and never the SPA's `index.html`, while a reload on `/einstellungen` returns the app. Covered in Task 2 and Task 8.
4. **Large text on a phone.** At 375 px width the shell has no horizontal scrolling. Covered in Task 8.
5. **No external requests.** Loading the app makes no request to another host. Covered in Task 8.

---

### Task 1: Shared package

The workspace root, `tsconfig.base.json`, the quality gate and the hooks exist from plan 0. This task adds the first package.

**Files:**
- Modify: `.gitignore` (add `apps/web/public/app-icons/`, `apps/api/dist-types/` if missing)
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/index.ts`, `packages/shared/src/api.ts`
- Test: `packages/shared/test/api.test.ts`

**Interfaces:**
- Produces:
  - `healthResponseSchema` (Zod) and its type `HealthResponse = { status: 'ok' | 'degraded'; db: 'ok' | 'error'; version: string }`
  - `apiErrorSchema` and its type `ApiError = { error: string }`
  - Both exported from the package `@wegweiser/shared`.
- Root scripts used by later tasks (added here to the plan 0 root `package.json`): `typecheck` (`pnpm -r --if-present run typecheck`), `test` (`pnpm -r --if-present run test`), `lint:css` (`pnpm -r --if-present run lint:css`). `check` from plan 0 stays the lint and format gate.

- [ ] **Step 1: Create the package files.**
  - `packages/shared/package.json`: name `@wegweiser/shared`, `"private": true`, `"type": "module"`, all dependencies `"catalog:"` (`zod`, `vitest`, `typescript`).
  - It exports its TypeScript source (`"exports": { ".": "./src/index.ts" }`). Wrangler and Vitest bundle it directly; the Angular app maps it with tsconfig `paths` (Task 7).
  - `packages/shared/tsconfig.json` extends `tsconfig.base.json`.
- [ ] **Step 2: Write the failing test** `packages/shared/test/api.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { apiErrorSchema, healthResponseSchema } from '../src/index';

describe('healthResponseSchema', () => {
  it('accepts a healthy response', () => {
    const body = { status: 'ok', db: 'ok', version: 'abc1234' };
    expect(healthResponseSchema.parse(body)).toEqual(body);
  });
  it('rejects an unknown db state', () => {
    expect(() => healthResponseSchema.parse({ status: 'ok', db: 'maybe', version: 'x' })).toThrow();
  });
});

describe('apiErrorSchema', () => {
  it('requires an error code', () => {
    expect(apiErrorSchema.parse({ error: 'not_found' })).toEqual({ error: 'not_found' });
    expect(() => apiErrorSchema.parse({})).toThrow();
  });
});
```

- [ ] **Step 3: Run the test.** `pnpm install && pnpm --filter @wegweiser/shared test`. Expected: FAIL, because `../src/index` does not exist.
- [ ] **Step 4: Implement** both schemas in `packages/shared/src/api.ts` and re-export them from `src/index.ts`. The package scripts are `test` (`vitest run`, or `vp test run` if the decision record keeps Vite+ for tests) and `typecheck` (`tsc --noEmit`).
- [ ] **Step 5: Run the checks.** `pnpm --filter @wegweiser/shared test && pnpm run typecheck && pnpm run check && pnpm run check:catalog`. Expected: PASS.
- [ ] **Step 6: Commit.** `feat(shared): add health and error schemas`

### Task 2: API Worker with health endpoint and D1

**Files:**
- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/tsconfig.types.json`, `apps/api/wrangler.jsonc`, `apps/api/vitest.config.ts`
- Create: `apps/api/src/env.ts`, `apps/api/src/app.ts`, `apps/api/src/index.ts`, `apps/api/src/routes/health.ts`
- Create: `apps/api/src/db/client.ts`, `apps/api/src/db/schema.ts`, `apps/api/src/db/ping.ts`, `apps/api/drizzle.config.ts`, `apps/api/migrations/.gitkeep`
- Test: `apps/api/test/health.test.ts`, `apps/api/test/errors.test.ts`

**Interfaces:**
- Consumes: `healthResponseSchema` and `ApiError` from `@wegweiser/shared`.
- Produces:
  - `interface Env { DB: D1Database; ASSETS: Fetcher; APP_VERSION: string }` and `type AppEnv = { Bindings: Env }` in `env.ts`
  - `createApp()` in `app.ts`, which returns the chained Hono value with all routes mounted under `/api`. Return the chain itself, not a widened `Hono` type, or the RPC types are lost.
  - `type AppType = ReturnType<typeof createApp>` in `index.ts`, used by `hc` in Task 7
  - `export default app` in `index.ts`: the Worker
  - `createDb(d1: D1Database)` and `type Db` in `db/client.ts`
  - `pingDb(db: Db): Promise<boolean>` in `db/ping.ts`
  - `GET /api/health`:
    - returns 200 `{ status: 'ok', db: 'ok', version }`
    - returns 503 `{ status: 'degraded', db: 'error', version }` when the database is down
  - Every unknown `/api/*` path returns 404 `{ error: 'not_found' }`.
  - Every uncaught error returns 500 `{ error: 'internal_error' }`.
  - Every `/api` response carries Hono's `secureHeaders()` headers.
- Package scripts:
  - `dev`: `wrangler dev`
  - `test`: `vitest run`
  - `typecheck`: `tsc --noEmit`
  - `build:types`: `tsc -p tsconfig.types.json`, which emits declarations to `dist-types/`; `package.json` `"types"` points to `./dist-types/index.d.ts`
  - `db:generate`: `drizzle-kit generate`
  - `db:migrate:local`: `wrangler d1 migrations apply DB --local`

- [ ] **Step 1: Write `wrangler.jsonc`.**
  - `"name": "wegweiser"`, `"main": "src/index.ts"`.
  - `compatibility_date`: today's date.
  - `"compatibility_flags": ["nodejs_compat"]`. Better Auth in 1b needs native scrypt, see the Workers CPU limit research.
  - `assets`:
    - `"directory": "../web/dist/web/browser"`
    - `"binding": "ASSETS"`
    - `"not_found_handling": "single-page-application"`
    - `"run_worker_first": ["/api/*"]`
  - `d1_databases`: binding `DB`, `database_name` `wegweiser`, `database_id` `00000000-0000-0000-0000-000000000000` (placeholder until the prerequisites are done), `migrations_dir` `migrations`.
  - `vars`: `{ "APP_VERSION": "dev" }`.
- [ ] **Step 2: Configure the tests.**
  - Add the Cloudflare Vitest integration to the catalog (Vitest itself is already there). Check `pnpm view @cloudflare/vitest-pool-workers deprecated`: if it names `@cloudflare/vitest-plugin` as the successor, use that; otherwise use `@cloudflare/vitest-pool-workers` with its `cloudflareTest()` Vite plugin.
  - Point it to `wrangler.jsonc`. If the test runtime refuses the missing assets directory, turn assets off in the test config only.
  - Apply local migrations in the test setup with the integration's `applyD1Migrations` helper.
- [ ] **Step 3: Write the failing tests.**

```ts
// apps/api/test/health.test.ts
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from '@wegweiser/shared';
import app from '../src/index';

describe('GET /api/health', () => {
  it('reports ok when the database answers', async () => {
    const res = await app.request('/api/health', {}, env);
    expect(res.status).toBe(200);
    expect(healthResponseSchema.parse(await res.json())).toEqual({ status: 'ok', db: 'ok', version: 'dev' });
  });

  it('reports degraded with 503 when the database fails', async () => {
    const brokenDb = { prepare: () => { throw new Error('down'); } } as unknown as D1Database;
    const res = await app.request('/api/health', {}, { ...env, DB: brokenDb });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'degraded', db: 'error', version: 'dev' });
  });

  it('sets secure headers', async () => {
    const res = await app.request('/api/health', {}, env);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
```

```ts
// apps/api/test/errors.test.ts
import { env } from 'cloudflare:test';
import { expect, it } from 'vitest';
import app from '../src/index';

it('answers unknown api paths with a JSON 404', async () => {
  const res = await app.request('/api/does-not-exist', {}, env);
  expect(res.status).toBe(404);
  expect(res.headers.get('content-type')).toContain('application/json');
  expect(await res.json()).toEqual({ error: 'not_found' });
});
```

- [ ] **Step 4: Run the tests.** `pnpm --filter @wegweiser/api test`. Expected: FAIL, because `../src/index` does not exist.
- [ ] **Step 5: Implement the API.**
  - `createApp()`:
    - `new Hono<AppEnv>()`
    - `secureHeaders()` middleware
    - `notFound` and `onError` handlers that return the JSON bodies above (`onError` also logs the error with `console.error`)
    - `basePath('/api').route('/health', health)`
  - The health route builds `createDb(c.env.DB)`, calls `pingDb` and sets the status code.
  - `pingDb` runs ``db.run(sql`select 1`)`` and returns `false` on any thrown error.
  - `schema.ts` is empty except for a comment: the tables arrive in 1b.
  - `index.ts` exports `type AppType` from the chained route value and `export default app`.
- [ ] **Step 6: Run the tests again.** `pnpm --filter @wegweiser/api test && pnpm --filter @wegweiser/api run typecheck && pnpm --filter @wegweiser/api run build:types`. Expected: PASS, and `apps/api/dist-types/index.d.ts` exists.
- [ ] **Step 7: Commit.** `git commit -m "feat(api): add hono worker with health check and d1 access"`

### Task 3: Design tooling and style guard

**Files:**
- Create: `tools/package.json` (`@wegweiser/tools`), `tools/tsconfig.json`
- Create: `tools/src/sprite.ts`, `tools/src/sync-design.ts`, `tools/src/app-icons.ts`, `tools/stylelint.config.mjs`
- Test: `tools/test/sprite.test.ts`, `tools/test/sync-design.test.ts`, `tools/test/app-icons.test.ts`, `tools/test/stylelint.test.ts`

**Interfaces:**
- Produces:
  - `buildSprite(icons: { name: string; svg: string }[]): string`
  - `syncDesign(sourceDir: string, webDir: string): Promise<string[]>`, which returns the written paths relative to `webDir`
  - `renderAppIcons(svg: string, outDir: string): Promise<void>`, which writes `icon-32.png`, `icon-180.png`, `icon-192.png` and `icon-512.png`
  - The shared Stylelint config `tools/stylelint.config.mjs`
- CLI entry points, run with Node 26 type stripping:
  - `node tools/src/sync-design.ts [sourceDir]`: default `design`, target `apps/web`
  - `node tools/src/app-icons.ts`: reads `apps/web/public/logos/WEGweiser-App-Icon-hell.svg` and writes to `apps/web/public/app-icons/`

`syncDesign` copies the following:

| Source in `design/` | Target in `apps/web/` |
|---|---|
| `tokens.css` | `src/design/tokens.css` |
| `components/bundle.css` | `src/design/bundle.css` |
| `fonts/*.woff2` | `src/design/fonts/` (the relative `url("fonts/…")` in `tokens.css` keeps working) |
| `assets/Logo/WEG-THS-Logo-vektor-hell.svg` and `-dunkel.svg` | `public/logos/` |
| `assets/Logo/WEGweiser-App-Icon-hell.svg` and `-dunkel.svg` | `public/logos/` |
| `buildSprite` of `assets/Icons/*.svg` | `public/icons.svg` |

Files are copied byte-identical. Missing `sourceDir` throws `Error('Design source not found: <path>')`.

- [ ] **Step 1: Write the failing tests.** Names and assertions:
  - `sprite.test.ts`
    - "wraps each icon in a symbol with its viewBox":
      - Input `{ name: 'check', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke="currentColor"><path d="M5 12l4 4L19 7"/></svg>' }`.
      - The output contains `<symbol id="check" viewBox="0 0 24 24">` and the `<path d="M5 12l4 4L19 7"/>`.
    - "keeps currentColor": the output contains `currentColor` and no `stroke="#`.
    - "sorts symbols by name": input `b`, `a`; `indexOf('id="a"') < indexOf('id="b"')`.
    - "throws on an svg without viewBox": `toThrow('Icon check has no viewBox')`.
  - `sync-design.test.ts`, with a temp `sourceDir` built in the test with one file of each kind:
    - "copies tokens, bundle, fonts and logos unchanged": the bytes are equal.
    - "writes the icon sprite": `public/icons.svg` contains `id="` for each fixture icon.
    - "fails when the source is missing": rejects with `'Design source not found: '`.
  - `app-icons.test.ts`, "renders four PNG sizes": each file starts with the PNG signature, and the IHDR width and height (bytes 16–23) equal 32, 180, 192 and 512.
  - `stylelint.test.ts`, using `stylelint.lint({ code, config })`:
    - `a { color: #fff; }` reports rule `color-no-hex`.
    - `a { padding: 4px; }` reports rule `unit-disallowed-list`.
    - `a { padding: var(--space-2); color: var(--text); }` reports no warnings.
- [ ] **Step 2: Run the tests.** `pnpm --filter @wegweiser/tools test`. Expected: FAIL, because the modules are missing.
- [ ] **Step 3: Implement the tooling.**
  - `buildSprite`: the sprite header is `<svg xmlns="http://www.w3.org/2000/svg">`. Extract `viewBox` and the inner markup with one regex over the root `<svg>` element.
  - The Stylelint config: `color-no-hex: true`, `unit-disallowed-list: ['px']`, `color-named: 'never'`.
  - Add `stylelint` to the catalog, and add `'**/*.css': 'stylelint --config tools/stylelint.config.mjs'` for files under `apps/web/src/app/` to the `staged` block of `vite.config.ts`, so the hook enforces the token rule too. `design/` copies and `app-tokens.css` are excluded.
- [ ] **Step 4: Run the tests again.** `pnpm --filter @wegweiser/tools test`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "build(tools): add design sync, icon sprite, app icons and style guard"`

### Task 4: Angular app with the design system

**Files:**
- Create via the CLI: `apps/web/` with `angular.json`, `src/main.ts`, `src/app/app.ts`, `src/app/app.config.ts`, `src/app/app.routes.ts`
- Create: `apps/web/src/design/app-tokens.css`, `apps/web/src/styles.css`, `apps/web/public/manifest.webmanifest`, `apps/web/public/_headers`
- Modify: `apps/web/src/index.html`
- Generated by Task 3 and committed: `apps/web/src/design/*`, `apps/web/public/logos/*`, `apps/web/public/icons.svg`
- Test: `apps/web/src/app/app.spec.ts`

**Interfaces:**
- Consumes: `syncDesign`, `renderAppIcons` and the Stylelint config (Task 3).
- Produces:
  - The global styles, imported in this order in `styles.css`: `tokens.css`, `bundle.css`, `app-tokens.css`
  - The inline boot script in `index.html`, which sets `data-theme` and `data-textsize` before Angular starts
  - The storage key `wg.settings` with the JSON shape `{ theme: 'system' | 'light' | 'dark'; textSize: 'normal' | 'large' }`
  - Package scripts:
    - `start`
    - `build`, which outputs `dist/web/browser`
    - `test` (`ng test --watch=false`)
    - `typecheck`
    - `lint:css` (`stylelint "src/app/**/*.css" --config ../../tools/stylelint.config.mjs`)
    - `prebuild` and `prestart` (`node ../../tools/src/app-icons.ts`)

- [ ] **Step 1: Generate the app.**
  - Run `pnpm dlx @angular/cli@latest new web --directory apps/web --style css --routing --ssr false --skip-git --skip-install --package-manager pnpm`.
  - Keep the CLI defaults: standalone, zoneless, Vitest test runner. If the installed CLI asks for other flags, choose the same options.
  - Move every dependency version the CLI wrote into the `pnpm-workspace.yaml` catalog and replace it with `"catalog:"` in `apps/web/package.json`. Apply the exact catalog, override and config lines from the decision record (including the `angular-eslint` setup for templates and any `fmt` option for Angular). Then run `pnpm install` from the root and verify with `pnpm why vitest` (one version).
  - Add `"fixed": [["@wegweiser/api", "@wegweiser/web"]]` to `.changeset/config.json` and a changeset `.changeset/skeleton.md` (`minor` for both packages, summary "Add the app skeleton").
- [ ] **Step 2: Copy the design system.** Run `node tools/src/sync-design.ts`. `app-tokens.css` defines `--logo-min-w: 15rem;`, which is at least 240 px at any root size.
- [ ] **Step 3: Write the failing test** `app.spec.ts`: "renders the WEGweiser wordmark". The element `.wg-wordmark` has text `WEGweiser`, and `.wg-wordmark__weiser` has text `weiser`. The `lang` attribute lives in `index.html`, so Playwright checks it in Task 8.
- [ ] **Step 4: Run the test.** `pnpm --filter @wegweiser/web test`. Expected: FAIL, because the default CLI template has no wordmark.
- [ ] **Step 5: Implement the app shell basics.** `App` renders the wordmark span and a `<router-outlet />`. The shell follows in Task 7.
- [ ] **Step 6: Update `index.html`.**
  - `<html lang="de">`, title `WEGweiser`.
  - Links to `manifest.webmanifest`, favicon `app-icons/icon-32.png` and `apple-touch-icon` `app-icons/icon-180.png`.
  - A small inline `<script>` before `<app-root>` that:
    - reads `localStorage['wg.settings']` inside try/catch
    - resolves `system` with `matchMedia('(prefers-color-scheme: dark)')`
    - sets `document.documentElement.dataset.theme` to `light` or `dark`
    - sets `document.documentElement.dataset.textsize` only when the value is `large`
- [ ] **Step 7: Write `manifest.webmanifest`.**
  - `"name": "WEGweiser"`, `"lang": "de"`, `"display": "standalone"`
  - The icons 192 and 512
  - `theme_color` and `background_color` copied from the token values `--brand` and `--bg`. A manifest cannot reference CSS variables, so this is the one documented hex exception; it gets a comment in the README.
- [ ] **Step 8: Write `_headers`.** For `/*`: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`.
- [ ] **Step 9: Run all checks.** `pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run build && pnpm --filter @wegweiser/web run lint:css`. Expected: PASS, and `apps/web/dist/web/browser/index.html` exists.
- [ ] **Step 10: Commit.** `git commit -m "feat(web): add angular app with design system, boot theme script and manifest"`

### Task 5: UI primitives with Storybook and component tests

**Files:**
- Create: `apps/web/src/app/ui/icon.ts`, `apps/web/src/app/ui/icon-names.ts`, `apps/web/src/app/ui/wordmark.ts`, `apps/web/src/app/ui/status-chip.ts`, `apps/web/src/app/ui/weg-logo.ts`, `apps/web/src/app/ui/status.ts`
- Test: `tools/test/icon-names.test.ts`
- Create: `apps/web/.storybook/main.ts`, `apps/web/.storybook/preview.ts`, `apps/web/.storybook/vitest.setup.ts`, `apps/web/vitest.storybook.config.ts`
- Test (stories with `play` functions): `apps/web/src/app/ui/icon.stories.ts`, `wordmark.stories.ts`, `status-chip.stories.ts`, `weg-logo.stories.ts`

**Interfaces:**
- Produces:
  - `IconComponent`:
    - selector `wg-icon`
    - inputs `name: IconName` (required) and `label?: string`
    - renders `<svg class="wg-ic"><use [attr.href]="'icons.svg#' + name"/></svg>`. The path is relative on purpose: the app resolves it against `<base href="/">`, and the Storybook resolves it against its own location, wherever it is served. Logo `src` paths are relative for the same reason.
    - without a label: `aria-hidden="true"`; with a label: `role="img"` and `aria-label`
  - `ICON_NAMES` in `apps/web/src/app/ui/icon-names.ts`: a `const` array of the 35 icon file names (without `.svg`), and `type IconName = (typeof ICON_NAMES)[number]`. A test in `tools/test/icon-names.test.ts`, "every icon name has a symbol in the sprite", reads the committed `apps/web/public/icons.svg` and expects `id="<name>"` for each entry. It does not read `design/`, which is not in the repository.
  - `WordmarkComponent`:
    - selector `wg-wordmark`
    - renders the exact wordmark markup from the Global Constraints
  - `StatusChipComponent`:
    - selector `wg-status-chip`
    - input `status: StatusKind`
    - renders `<span class="wg-chip wg-chip--{variant}"><wg-icon [name]="icon" /> {label}</span>`
  - `StatusKind`, `STATUS_META: Record<StatusKind, { label: string; icon: IconName; variant: 'neutral' | 'info' | 'success' | 'warning' | 'danger' }>` in `status.ts`, with these values:

| Key | Label | Icon | Variant |
|---|---|---|---|
| `draft` | Entwurf | `circle-dashed` | neutral |
| `in-review` | In Prüfung | `eye` | info |
| `awaiting-approval` | Wartet auf Freigabe | `hourglass` | warning |
| `query` | Rückfrage | `message` | warning |
| `approved` | Freigegeben | `check-circle` | success |
| `rejected` | Abgelehnt | `x-circle` | danger |
| `done` | Erledigt | `check` | neutral |
| `overdue` | Überfällig | `clock` | danger |

  - `WegLogoComponent`:
    - selector `wg-weg-logo`
    - renders both logo files with `wg-logo wg-logo--light` and `wg-logo wg-logo--dark`; `bundle.css` switches them by theme
    - `alt` set from `WEG_IDENTITY.logoAlt` on the visible one; the hidden one is hidden via CSS, so it needs no ARIA change
    - `min-width: var(--logo-min-w)`
  - Script `test:stories`: `vitest run --config vitest.storybook.config.ts`. It runs two projects, `stories-light` and `stories-dark`.
  - Script `storybook`: `storybook dev -p 6006`.
  - Script `build-storybook`.

- [ ] **Step 1: Set up Storybook.**
  - Run `pnpm dlx storybook@latest init` in `apps/web` and choose `@storybook/angular-vite`.
  - Add `@storybook/addon-a11y` and `@storybook/addon-vitest`.
  - `main.ts`: `staticDirs: ['../public']`.
  - `preview.ts`:
    - imports `../src/styles.css`
    - declares the global `theme` (toolbar `light` or `dark`)
    - sets `parameters.a11y = { test: 'error' }`
    - adds a decorator that sets `document.documentElement.dataset.theme = context.globals.theme ?? __WG_THEME__`
  - `vitest.storybook.config.ts` defines two projects with the `storybookTest` plugin, browser mode (Playwright provider, headless Chromium), and `define: { __WG_THEME__: '"light"' }` or `'"dark"'`. This is how every story's automatic axe check runs in both themes.
- [ ] **Step 2: Write the stories with `play` assertions.** They fail at first, because the components do not exist yet.
  - `status-chip.stories.ts`: one story per `StatusKind`, generated from `STATUS_META`. Each `play` asserts:
    - `canvas.getByText(meta.label)` is visible
    - the `use` element's `href` is `icons.svg#${meta.icon}`
    - the chip has class `wg-chip--${meta.variant}`
  - `icon.stories.ts`:
    - `Decorative`: the svg has `aria-hidden="true"`.
    - `Labelled` with `label: 'Suchen'`: `canvas.getByRole('img', { name: 'Suchen' })` exists.
  - `wordmark.stories.ts`: `.wg-wordmark` has text `WEGweiser`, its first text node is `WEG`, and `em.wg-wordmark__weiser` has text `weiser`. The computed `font-size` of `.wg-wordmark` is at least 1.375 × the root font size.
  - `weg-logo.stories.ts`: exactly one `img` is visible: the one with `-hell.svg` in light, with `-dunkel.svg` in dark.
- [ ] **Step 3: Run the stories.** `pnpm --filter @wegweiser/web run test:stories`. Expected: FAIL, because the imports do not resolve.
- [ ] **Step 4: Implement** the four components and `status.ts`. Each is a standalone component with `ChangeDetectionStrategy.OnPush` and signal inputs.
- [ ] **Step 5: Run all checks again.** `pnpm --filter @wegweiser/web run test:stories && pnpm --filter @wegweiser/web run lint:css`. Expected: PASS in both projects, with no axe violations.
- [ ] **Step 6: Commit.** `git commit -m "feat(web): add icon, wordmark, status chip and logo with storybook tests"`

### Task 6: Settings for theme and text size

**Files:**
- Create: `apps/web/src/app/settings/settings-store.ts`, `apps/web/src/app/settings/theme-applier.ts`, `apps/web/src/app/settings/settings-page.ts`, `apps/web/src/app/settings/settings-page.html`
- Test: `apps/web/src/app/settings/settings-store.spec.ts`, `apps/web/src/app/settings/theme-applier.spec.ts`, `apps/web/src/app/settings/settings-page.stories.ts`

**Interfaces:**
- Consumes: the storage key and JSON shape from Task 4 (the boot script and the store must agree).
- Produces:
  - `type ThemePreference = 'system' | 'light' | 'dark'` and `type TextSize = 'normal' | 'large'`
  - `SettingsStore`, root injectable:
    - `theme: Signal<ThemePreference>`, `textSize: Signal<TextSize>`
    - `setTheme(t: ThemePreference): void`, `setTextSize(s: TextSize): void`
    - takes `SETTINGS_STORAGE: InjectionToken<Storage | null>`, which defaults to `localStorage` inside try/catch, else `null`
  - `ThemeApplier`, root injectable started from `app.config.ts` via `provideAppInitializer`:
    - an effect that writes `data-theme` (resolved) and `data-textsize` on `document.documentElement`
    - listens to `matchMedia('(prefers-color-scheme: dark)')` changes while the preference is `system`
  - `SettingsPage`, route `einstellungen`:
    - page title `Einstellungen`
    - fieldset `Darstellung` with radios `Wie das System`, `Hell`, `Dunkel`
    - fieldset `Schriftgröße` with radios `Normal`, `Groß`
    - hint `Die Einstellung gilt für dieses Gerät.`
    - uses `wg-fieldset`, `wg-check` and `wg-hint`

- [ ] **Step 1: Write the failing unit tests** in `settings-store.spec.ts`:
  - "defaults to system and normal": with an empty storage, `theme() === 'system'` and `textSize() === 'normal'`.
  - "persists changes": after `setTheme('dark')`, storage `wg.settings` equals `{"theme":"dark","textSize":"normal"}`.
  - "ignores invalid stored values": storage `{"theme":"pink","textSize":"huge"}` gives the defaults.
  - "works without storage": with `SETTINGS_STORAGE` = `null` and with a storage whose `getItem` and `setItem` throw, there is no exception, and `setTheme('light')` still updates the signal.
- [ ] **Step 2: Write the failing unit tests** in `theme-applier.spec.ts`, with a fake `matchMedia`:
  - "resolves system to dark when the media query matches": `dataset.theme === 'dark'`.
  - "follows a system change while on system": the fake fires `change` with `matches: false`, then `dataset.theme === 'light'`.
  - "sets data-textsize only for large": after `setTextSize('large')` it is `'large'`; after `'normal'` the attribute is absent.
- [ ] **Step 3: Run the tests.** `pnpm --filter @wegweiser/web test`. Expected: FAIL.
- [ ] **Step 4: Implement** `SettingsStore`, `ThemeApplier` and `SettingsPage`. The page binds the radios to the store, with native inputs and labels so they work by keyboard.
- [ ] **Step 5: Write the story** `settings-page.stories.ts`. Its `play` function clicks the label `Dunkel` and asserts `document.documentElement.dataset.theme === 'dark'`; then it clicks `Groß` and asserts `dataset.textsize === 'large'`.
- [ ] **Step 6: Run all tests.** `pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run test:stories`. Expected: PASS.
- [ ] **Step 7: Commit.** `git commit -m "feat(web): add per-device theme and text size settings"`

### Task 7: App shell, routing and typed API client

**Files:**
- Create: `apps/web/src/app/shell/shell.ts`, `apps/web/src/app/shell/shell.html`, `apps/web/src/app/shell/shell.css`, `apps/web/src/app/shell/nav-items.ts`
- Create: `apps/web/src/app/pages/overview-page.ts`, `apps/web/src/app/pages/not-found-page.ts`
- Create: `apps/web/src/app/api/api-client.ts`, `apps/web/src/app/api/app-version.ts`, `apps/web/src/app/weg-identity.ts`
- Modify: `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.ts`, `apps/web/tsconfig.json` (`strict: true`, `skipLibCheck: true`)
- Test: `apps/web/src/app/api/app-version.spec.ts`, `apps/web/src/app/shell/shell.stories.ts`

**Interfaces:**
- Consumes:
  - `type AppType` from `@wegweiser/api` (the declarations from `build:types`, Task 2)
  - `healthResponseSchema` (Task 1)
  - `IconComponent`, `WordmarkComponent`, `WegLogoComponent` (Task 5)
  - `SettingsPage` (Task 6)
- Produces:
  - `API_CLIENT: InjectionToken<ReturnType<typeof hc<AppType>>>`, with factory `hc<AppType>('/', { fetch: globalThis.fetch.bind(globalThis) })`
  - `AppVersion`, root injectable:
    - `version: Signal<string | null>`, loaded once with Angular `resource()` from `client.api.health.$get()`
    - parses the body with `healthResponseSchema`
    - on network or parse errors the value is `null`, and nothing throws
  - `WEG_IDENTITY: { address: string; contactEmail: string; logoAlt: string }` in `weg-identity.ts`. In 1a it holds invented example values (`Musterstraße 1, 12345 Musterstadt`, `beirat@example.org`, `Logo der WEG Musterstraße 1`), because the repository is public. Where the real values live is decided before the first deploy (see Prerequisites). `WegLogoComponent` (Task 5) imports it too.
  - `NAV_ITEMS: readonly { path: string; label: string; icon: IconName }[]` = `[{ path: '', label: 'Übersicht', icon: 'home' }, { path: 'einstellungen', label: 'Einstellungen', icon: 'user' }]`
  - Routes:
    - `''` gives `OverviewPage`, `einstellungen` gives `SettingsPage`, `**` gives `NotFoundPage`
    - page titles via the route `title`: `Übersicht – WEGweiser`, `Einstellungen – WEGweiser`, `Seite nicht gefunden – WEGweiser`
  - Shell markup:
    - first focusable element: a skip link `Zum Inhalt springen` to `#main`, styled in `shell.css` with tokens only
    - `wg-shell` with `<nav class="wg-nav" aria-label="Hauptnavigation">`, which holds the wordmark brand block with `WEG_IDENTITY.address` underneath and the `routerLinkActive` links with `ariaCurrentWhenActive="page"`
    - `<main id="main" class="wg-main" tabindex="-1">`
    - `wg-tabbar` with the same items
    - `wg-footer` with the `wg-weg-logo`, `Verwaltungsbeirat der WEG {WEG_IDENTITY.address} · {WEG_IDENTITY.contactEmail}`, and `Version {version}` when the version is known
  - `OverviewPage`:
    - overline `WEGweiser`, title `Übersicht`
    - text `Hier entstehen Aufgaben, Termine und Sitzungen. Die ersten Bereiche folgen mit den nächsten Ausbaustufen.`
  - `NotFoundPage`: title `Seite nicht gefunden`, text `Diese Adresse gibt es nicht.`, link `Zur Übersicht`.

- [ ] **Step 1: Write the failing test** `app-version.spec.ts`, with a stub client injected through `API_CLIENT`:
  - "exposes the version from the health endpoint": the stub `$get` resolves `new Response(JSON.stringify({ status: 'ok', db: 'ok', version: 'abc1234' }))`. After `await TestBed.inject(ApplicationRef).whenStable()`, `version() === 'abc1234'`.
  - "is null when the request fails": the stub rejects, and `version() === null`.
  - "is null when the body does not match the schema": the body is `{ foo: 1 }`, and `version() === null`.
- [ ] **Step 2: Write the failing story** `shell.stories.ts`:
  - It renders the shell with the router (`provideRouter` with the real routes) and a stubbed `AppVersion`.
  - `play` asserts:
    - the first `Tab` focuses the link `Zum Inhalt springen`
    - `canvas.getByRole('navigation', { name: 'Hauptnavigation' })` contains the links `Übersicht` and `Einstellungen`
    - the active link has `aria-current="page"`
    - the footer shows `Version abc1234`
- [ ] **Step 3: Run the tests.** `pnpm --filter @wegweiser/api run build:types && pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run test:stories`. Expected: FAIL.
- [ ] **Step 4: Implement** the client, `AppVersion`, the shell, the pages and the routes.
  - In `apps/web/tsconfig.json`, map `@wegweiser/shared` to `../../packages/shared/src/index.ts` via `paths`.
  - Add a web script `gen` (`pnpm --filter @wegweiser/api run build:types && node ../../tools/src/app-icons.ts`), and call it from `prestart`, `prebuild`, `pretest`, `pretest:stories` and `pretypecheck`. This replaces the Task 4 `prebuild`/`prestart` hooks, so no web command ever sees stale API types or missing icons.
- [ ] **Step 5: Run all checks.** `pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run test:stories && pnpm run typecheck && pnpm run lint`. Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(web): add app shell, routes and typed api client"`

### Task 8: End-to-end tests with Playwright

**Files:**
- Create: `e2e/package.json` (`@wegweiser/e2e`), `e2e/playwright.config.ts`
- Modify: `package.json` (add `"e2e"` to `workspaces`)
- Test: `e2e/tests/shell.spec.ts`, `e2e/tests/settings.spec.ts`, `e2e/tests/a11y.spec.ts`, `e2e/tests/platform.spec.ts`

**Interfaces:**
- Consumes: everything above, served by `wrangler dev` on port 8787.
- Produces: the script `test:e2e` (`playwright test`), used by CI.

- [ ] **Step 1: Write `playwright.config.ts`.**
  - `webServer.command`: `pnpm --filter @wegweiser/web run build && pnpm --filter @wegweiser/api run db:migrate:local && pnpm --filter @wegweiser/api run dev --port 8787`
  - `url`: `http://localhost:8787/api/health`
  - `reuseExistingServer: !process.env.CI`
  - `use.baseURL`: `process.env.BASE_URL ?? 'http://localhost:8787'`. The `webServer` block is set only when `BASE_URL` is unset, so the same tests run as end-to-end tests against the deployed app (Task 9).
  - Tests tagged `@smoke` are the ones that are safe against production: read-only, no settings left behind.
  - Projects:
    - `desktop`: Chromium, 1280×800
    - `phone`: Chromium, 375×812, `isMobile`
  - `use.locale`: `de-DE`
- [ ] **Step 2: Write the failing tests.** Names and assertions:
  - `shell.spec.ts`:
    - "shows the shell with wordmark and title" `@smoke`: `page.goto('/')`, title `Übersicht – WEGweiser`, `.wg-wordmark` visible, `html[lang="de"]` present.
    - "reload on a deep link returns the app" `@smoke`: `goto('/einstellungen')`, then `reload()`, heading `Einstellungen` visible.
    - "unknown page shows not found": `goto('/gibt-es-nicht')`, heading `Seite nicht gefunden` visible.
    - "skip link is the first tab stop and focus is visible": press `Tab`; the focused element has text `Zum Inhalt springen`, and its computed `outline-style` is not `none`.
  - `settings.spec.ts`:
    - "theme choice survives a reload": select `Dunkel`, `reload()`, `html[data-theme="dark"]`.
    - "dark system preference applies before first paint":
      - `browser.newContext({ colorScheme: 'dark' })`
      - before `goto`, add an init script that records `document.documentElement.dataset.theme` on `DOMContentLoaded` into `window.__themeAtDcl`
      - assert `'dark'`
    - "large text has no horizontal scroll on a phone": phone project only; select `Groß`; `document.documentElement.scrollWidth <= window.innerWidth`.
  - `a11y.spec.ts`: "no axe violations on overview and settings in light and dark". For each path (`/`, `/einstellungen`) and each `colorScheme` (light, dark), `new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()` gives `violations` equal to `[]`.
  - `platform.spec.ts`:
    - "unknown api path returns JSON 404" `@smoke`: `request.get('/api/nope')`, status 404, body `{ error: 'not_found' }`.
    - "no request leaves the origin" `@smoke`: collect `page.on('request')` URLs while loading `/` and `/einstellungen`; each URL's origin equals the origin of `baseURL`.
    - "fonts are self-hosted and load" `@smoke`: `document.fonts.check('1rem Lato')` and `document.fonts.check('italic 700 1rem "EB Garamond"')` are both `true` after `document.fonts.ready`.
    - "health reports ok" `@smoke`: `request.get('/api/health')`, status 200, body matches `healthResponseSchema` with `status: 'ok'`.
- [ ] **Step 3: Run the tests.** `pnpm exec playwright install chromium && pnpm --filter @wegweiser/e2e run test:e2e`. Expected: FAIL only where behavior is missing. Fix the app code, never by weakening a test. Then all tests PASS in both projects.
- [ ] **Step 4: Commit.** `git commit -m "test(e2e): add playwright tests for shell, settings, a11y and platform"`

### Task 9: CI jobs, deploy and README

**Files:**
- Create: `.github/workflows/deploy.yml`, `.github/workflows/storybook.yml`, `apps/web/wrangler.storybook.jsonc`
- Create: `apps/web/src/design/fonts/OFL-EBGaramond.txt`, `apps/web/src/design/fonts/OFL-Lato.txt`. Both fonts are under the SIL Open Font License, which requires the license text next to redistributed font files, and a public repository redistributes them.
- Modify: `.github/workflows/ci.yml` (jobs `test`, `build`, `e2e`), `package.json` (root script `ci`), `apps/api/wrangler.jsonc` (real `database_id`), `sonar-project.properties` (sources, tests, coverage report path), `README.md` (sections for the app)

**Interfaces:**
- Consumes: all package scripts above, and the prerequisites from Alex.
- Produces:
  - Root script `ci` runs, in order: `check`, `check:catalog`, `typecheck`, `test`, the `test:stories`, `build` and `test:e2e` scripts of their workspaces. The jobs of `ci.yml` call these same scripts, so a local `pnpm run ci` reproduces them. It leaves out the steps that need the network or the pull request (`cve`, Commitlint), which stay in the `check` job from plan 0.
  - `ci.yml` (extends the file from plan 0; every new job follows its pinned actions, `permissions: contents: read` and `persist-credentials: false`):
    - job `test`: `typecheck`, `test` with coverage, `test:stories`; uploads the coverage report and then runs the SonarQube scan step that plan 0 added as the `sonar` job (move it here, since it needs coverage)
    - job `build`: `build` of the web workspace
    - job `e2e`: `pnpm exec playwright install --with-deps chromium`, then `test:e2e`; uploads `playwright-report/` and `test-results/` as artifacts on failure
    - the ruleset's required checks grow to `check`, `test`, `build`, `e2e`
  - `deploy.yml`:
    - runs on `push` to `main` after `ci` succeeds (`workflow_run`)
    - steps: setup as in `ci.yml`, `pnpm --filter @wegweiser/web run build`, `pnpm exec wrangler d1 migrations apply DB --remote`, `pnpm exec wrangler deploy --var APP_VERSION:${GITHUB_SHA::7}` in `apps/api`
    - uses the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
    - finally runs the end-to-end smoke tests against the deployed app: `pnpm exec playwright install --with-deps chromium && BASE_URL=https://wegweiser.<account>.workers.dev pnpm --filter @wegweiser/e2e run test:e2e --grep @smoke`. A failure marks the deploy red. Wrangler can roll back with `wrangler rollback`.
  - `apps/web/wrangler.storybook.jsonc`: a static-only Worker without `main`.
    - `"name": "wegweiser-storybook"`
    - `"assets": { "directory": "./storybook-static" }`
    - `"workers_dev": true`
  - `storybook.yml`:
    - runs on `push` to `main` after `ci` succeeds
    - `permissions: contents: read`
    - guard before deploying: `curl -s -o /dev/null -w '%{http_code}' https://wegweiser-storybook.<account>.workers.dev/` must not be `200`. Behind Access it answers with a redirect to `<team>.cloudflareaccess.com`. A `200` means Access is off, and the job fails without deploying.
    - builds Storybook (`pnpm --filter @wegweiser/web run build-storybook`), then deploys it with `pnpm exec wrangler deploy -c wrangler.storybook.jsonc` in `apps/web`
    - runs the same guard again after the deploy
  - Renovate (plan 0) keeps dependencies and action pins current; there is no Dependabot version-update config.

- [ ] **Step 1: Run the full suite locally.** Add the `ci` script and run `pnpm run ci`. Expected: PASS end to end.
- [ ] **Step 2: Write the workflows.** Check them with `pnpm dlx actionlint` (no output means pass).
- [ ] **Step 3: Add the font licenses.** Take the OFL texts from the upstream font projects (EB Garamond: `github.com/octaviopardo/EBGaramond12`, Lato: `latofonts.com`). Verify that both files contain "SIL OPEN FONT LICENSE".
- [ ] **Step 4: Extend `README.md` (English, created in plan 0).**
  - Purpose in two lines and a pointer to the spec.
  - Setup: Node 26, pnpm, `pnpm install`, `node tools/src/sync-design.ts` only when the design system changes.
  - Scripts and the four test layers, saying which test type belongs to which change:
    - an API route gets a Vitest test in workerd
    - a component gets a story with a `play` function, checked by axe in light and dark
    - a user flow gets a Playwright test
  - The manifest hex exception.
  - The deploy flow, the smoke tests after each deploy, and the Storybook behind Cloudflare Access (who grants access and where).
  - The public-repository rules from the Global Constraints (no secrets, invented example data only).
- [ ] **Step 5: Put the Storybook behind Access before any real content goes out.**
  - Write a placeholder `apps/web/storybook-static/index.html` containing only `Storybook folgt.`, and deploy it once by hand: `pnpm exec wrangler deploy -c wrangler.storybook.jsonc` in `apps/web`.
  - Alex enables Cloudflare Access for this Worker (Prerequisite 6).
  - Run the guard `curl` from `storybook.yml`. Expected: not `200`.
- [ ] **Step 6: Insert the real `database_id`** from Alex, then commit, push the branch and open the pull request.
  - `git commit -m "ci: add test, build, e2e, deploy and storybook"`
  - `git push -u origin feat/stage-1a-skeleton` and `gh pr create`.
  - Expected: all CI jobs are green on the pull request. Add `test`, `build` and `e2e` as required checks in the ruleset (Claude updates it after Alex's OK).
  - After merging, `deploy` (including the `@smoke` end-to-end tests against `wegweiser.<account>.workers.dev`) and `storybook` run on `main` and are green.
- [ ] **Step 7: Check the published results by hand.**
  - The app opens in a browser in light and dark.
  - The Storybook URL first asks for an e-mail address, then shows the stories after the one-time PIN. Icons and logos load.

## Out of scope for 1a

- Sign-in, roles and rights, CSP, custom domain: 1b.
- Audit log, notifications, Cron Triggers, mail provider: 1c.
- Sentry (error tracking): decided later; not part of the foundation or 1a.
- Comments and attachments with R2 (EU jurisdiction) and retention periods: stage 2.
- Service worker and push notifications: later extension.
