# Stage 1a: Skeleton, Design System and Test Pyramid – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployable WEGweiser skeleton on Vercel (Angular SPA plus NestJS API, Postgres, design system wired in, theme and text size switchable), also shipped as a Docker image, with all four test layers running locally and in CI from the start.

**Architecture:** The pnpm workspace from plan 0, extended with the apps. `apps/api` is a NestJS app; all its routes live under `/api`. On Vercel it is one project with the Root Directory `apps/api`: NestJS runs as one Vercel Function in `fra1`, and the Angular build from `apps/web` is copied into the project's `public/` folder, so Vercel's CDN serves it from the same origin (no CORS). In the Docker image the same NestJS app serves the Angular build itself. `packages/shared` holds the Zod schemas that are the API contract: the API validates input with them, and the web app parses every response with them. Database access goes through Drizzle on Postgres, and only code under `apps/api/src/db/` touches it (portability, spec §12.10).

**Tech Stack:**
- Runtime and language: Node 26 (from `engines.node`, as in plan 0), pnpm workspace with a strict catalog, TypeScript 6.0 (`~6.0.3`) in strict mode everywhere. Angular 22, the Nest CLI and typescript-eslint do not accept TypeScript 7 yet; `vp check` type-checks with its own TypeScript 7 port (tsrs) regardless.
- Frontend: Angular 22 (standalone, zoneless, signals, `httpResource`, CSS, no SSR), built, served and unit-tested by the Angular CLI.
- API: NestJS 12 (ESM, built by the Nest CLI with its default `tsc` builder), validated with Nest's built-in `StandardSchemaValidationPipe` and Zod 4 schemas (`nestjs-zod` does not support Nest 12 yet), `helmet`, Drizzle ORM (current stable 0.45.x, not the 1.0 release candidate) with `pg` (node-postgres) and drizzle-kit, `@nestjs/serve-static` 12 for the Docker image.
- Unit tests: Vitest 5, the version Vite+ bundles (`5.1.2` on 2026-12-12), one version for the whole workspace, held there by the `vite@*` and `vitest@*` overrides and checked by `pnpm check:vite-plus`. `packages/shared`, `tools` and `apps/api` run their tests with `vp test run`. API tests boot the Nest module with `@nestjs/testing` and `supertest` against PGlite (Postgres compiled to WebAssembly, in process, through `drizzle-orm/pglite`), so they need no database server. Decorator metadata comes from Vite+'s built-in Oxc transform, which reads `emitDecoratorMetadata` from `apps/api/tsconfig.json`; there is no `unplugin-swc`. Web unit tests use the Angular unit-test builder (`ng test`: Vitest, jsdom).
- Component tests: Storybook 11 with `@storybook/angular-vite`, `@storybook/addon-a11y` and `@storybook/addon-vitest` (Vitest browser mode with `@vitest/browser-playwright`, Chromium). The plan 0 spike checked only their peer ranges, so Task 5 proves the setup before it writes stories.
- End-to-end tests: `@playwright/test` with `@axe-core/playwright`, run against the Docker image with Postgres 18 (Docker Compose), and as smoke tests against the deployed app.
- Lint and formatting: `vp check --deny-warnings` from plan 0 (oxfmt, oxlint and type check, 0 errors and 0 warnings). Templates format with oxfmt's `angular-html` association. angular-eslint's TypeScript rules run in oxlint through `jsPlugins`; templates are linted by plain ESLint with angular-eslint (`apps/web/eslint.config.js`, `*.html` only), because oxlint cannot read them. `vp check` does not type-check templates; `ng build` and `ng test` do. Stylelint lints CSS.
- Tooling: `@resvg/resvg-js` for app icons, the Vercel CLI (`vercel`, a catalog dev dependency) for deploys.
- CI and repository tooling: GitHub Actions, Changesets, Renovate and the other tools from plan 0, with their rules in `docs/agents/tooling.md`.

**Spec:** `docs/superpowers/specs/2026-12-01-wegweiser-design.md`

**Depends on:** plan 0 (`2026-12-05-stage-0-repository-foundation.md`) is merged first. It provides the workspace, quality gate, hooks, Commitlint, Changesets, CI base, Renovate, CODEOWNERS and the repository ruleset, and its Task 3 records how Angular, NestJS and Vite+ fit together. Where this plan says "decision record", it means `docs/superpowers/decisions/2026-12-05-angular-with-vite-plus.md`; its section "Lines for plan 1a" holds the exact catalog, override, config and file contents that Tasks 2 and 4 copy. Read `docs/agents/tooling.md` before touching dependencies, configs, scripts, hooks or workflows, `docs/agents/testing.md` before tests and Storybook, and `docs/agents/ui.md` before anything the user sees.

**History:** This plan was first written for Cloudflare Workers, Hono and D1. Alex moved the stack to Vercel, NestJS, Neon and Vercel Blob on 2026-12-12 (spec §5); this version replaces the old one. On the same day it was aligned with the results of plan 0: the decision record and the repository files on `main`.

**Place in stage 1:** Stage 1 (Fundament) is split into three plans so the test setup is proven before the security-critical work. This is plan 1a.
- **1a (this plan):** skeleton, design system and tests.
- **1b:** sign-in, invitation and roles. It covers Better Auth with passkeys, TOTP and SSO, admin invitation and reset, the role and rights model, a CSP, and the custom domain `beirat.weg-ths.de`.
- **1c:** history, notifications and scheduling. It covers the append-only audit log, e-mail notifications (immediate, daily, off), Vercel Cron Jobs (and a scheduler for the Docker image) and the EU mail provider.

Comments and attachments with retention periods (Vercel Blob) move to stage 2, where tasks give them a parent.

## Prerequisites (Alex, before Task 10)

Plan 0 is done, including the repository settings and the ruleset. Tasks 1–9 run entirely locally; Tasks 8 and 9 need Docker on the machine. Task 10 needs these steps, which only Alex can do (each is a sub-issue of the stage 1a epic):

1. **Gate (#39).** Vercel Pro team, Vercel's and Neon's DPAs accepted, `fra1` and Frankfurt confirmed for functions, database and Blob store.
2. **Database (#40).** Neon Postgres in Frankfurt through the Vercel Marketplace, connected to the app project. The integration sets `DATABASE_URL` (pooled; the app uses it) and `DATABASE_URL_UNPOOLED` (direct) as sensitive variables that cannot be read back, so Alex copies the direct connection string from the Neon console into the GitHub secret `DATABASE_URL_UNPOOLED`; the deploy workflow runs the migrations with it. The Blob store is created now for the region check, but 1a does not use it.
3. **Logos (#43).** Before the first push of logos in Task 3: may the WEG and WEGweiser logos be public?
4. **WEG identity (#44).** `WEG_IDENTITY` (street address, contact e-mail, logo alt text) holds example values in 1a. Decide before the first deploy whether the real values go into a committed constant or into environment variables.
5. **Vercel projects and deploy credentials (#41).**
   - Project `wegweiser`: Root Directory `apps/api`, framework preset NestJS, function region `fra1`, **not** connected to the Git repository (only the workflows deploy).
   - Project `wegweiser-storybook`: framework preset "Other", no build command, not connected to Git.
   - GitHub secrets: `VERCEL_TOKEN`, `DATABASE_URL_UNPOOLED`. GitHub variables (not secret): `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_STORYBOOK_PROJECT_ID`, `APP_URL` (the production URL of `wegweiser`, `https://….vercel.app` until 1b moves it to the custom domain), `STORYBOOK_URL`.
6. **Storybook protection (#42).** In Task 10 Step 7, once the placeholder Storybook exists, Alex turns on Vercel Authentication for all deployments of `wegweiser-storybook`, production included.

## Global Constraints

- Code, comments, commit messages and repository docs are English. Every user-facing text is German, clear and factual, with no emojis. Texts in this plan avoid the forms of address (du or Sie) altogether, because the role-dependent address arrives in 1b.
- **Colors and sizes:** Colors, type sizes, spacing and radii come only from tokens (`var(--…)`). Component CSS under `apps/web/src/app/` contains no hex values and no `px` units, which Stylelint enforces (Task 3). A missing value becomes a token in `apps/web/src/design/app-tokens.css` first.
- **Components:** Use the `wg-*` classes from `bundle.css` before writing your own CSS.
- **Theme and text size:**
  - `data-theme="light|dark"` sits on `<html>` and follows the system by default. `tokens.css` has no `prefers-color-scheme` rule, so the app sets the attribute itself.
  - `data-textsize="large"` sets 20 px text instead of 17 px.
- **Spelling:** German UI texts and docs pass `pnpm cspell`. A new legitimate word goes into `.cspell.json` and `.codebook.toml` via `pnpm cspell:sync`; typos are fixed, never ignored.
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
- **API contract:** Every `@Body`, `@Query` and `@Param` declares a Zod schema (`@Body({ schema })`), checked by the global `StandardSchemaValidationPipe`. Every response the web app reads is parsed with the schema from `@wegweiser/shared`. Error bodies are always JSON `{ error: '<code>' }`.
- **Portability (spec §12.10):**
  - Only `apps/api/src/db/` imports Drizzle, `pg` or PGlite (plus the test helpers in `apps/api/test/support/`).
  - Nothing under `apps/api/src/` imports a `@vercel/*` package or reads a `VERCEL_*` variable. Vercel specifics live only in the function's entry `apps/api/src/vercel.ts`, the output builder `apps/api/scripts/build-vercel-output.ts`, `apps/api/vercel.json` and the workflows; Docker specifics only in `Dockerfile`, `compose.yaml` and the `WEB_DIST_DIR` switch in `app.module.ts`.
  - The app reads its configuration only through `readConfig` (Task 2).
- **Public repository:**
  - The code is public. The Storybook sits behind Vercel Authentication, and its workflow refuses to deploy when the Storybook URL answers without sign-in (Task 10).
  - Secrets never enter the repository. Local values live in `.env` (ignored); `.env.example` lists the names. `compose.yaml` holds only throwaway credentials for the local Postgres container.
  - Fixtures, stories and tests use only invented example data: no real names of owners, residents or HV staff, no real amounts.
  - Workflows declare minimal `permissions`, pin actions by commit SHA, never use `pull_request_target`, and deploy only after CI on `main` with `if: github.repository_owner == 'mheob'`.
- **Pull requests only:** `main` accepts no direct pushes. All of this plan is implemented on the branch `feat/9-stage-1a-skeleton` and merged by one pull request (or several, split along task boundaries). Commit messages follow Conventional Commits.
- **Working rules:** Test first. Small commits in Conventional Commits format (rules in `docs/agents/tooling.md`), checked by the hooks and CI from plan 0. Trailers follow the repository's contributing guide.
- **Dependencies:**
  - The rules of `docs/agents/tooling.md` apply: every external dependency is `"catalog:"`, newest stable, and an older version carries its reason as a comment at the catalog entry. `oxlint` and `oxfmt` are never direct dependencies; Vite+ provides them.
  - The deliberate pins come from the decision record: `typescript` stays on `~6.0.x` until Angular, the Nest CLI and typescript-eslint accept 7. `vite-plus` is pinned exactly, and `vite`, `vitest` and every `@vitest/*` package take the versions Vite+ declares (`vp toolchain`).
  - After every install, `pnpm why vitest` and `pnpm why typescript` each show exactly one version. From Task 4 on, `pnpm check:vite-plus` passes too.
  - `strictDepBuilds` stays on. A package whose install script fails the install goes into `allowBuilds` as `false` only when it ships prebuilt binaries, like the four Angular entries from the decision record. No build script is allowed (`true`) without Alex's OK.
  - Docker base images are pinned by digest, with the tag in a comment.
- **Framework rules** (decision record, pitfalls):
  - Angular code uses `inject()`, never constructor injection (`angular/prefer-inject`).
  - Components keep their template in a `templateUrl` file, because inline templates are not linted.
  - After `ng generate`, run `vp fmt`; the CLI formats new files with oxfmt's defaults.
  - Every test imports `describe`, `it`, `expect` and the rest from `vite-plus/test`, never from `vitest`; Angular specs too.
  - An Angular spec reads `fixture.nativeElement` as `unknown` and narrows it with `assert(host instanceof HTMLElement)`, without a type assertion.
  - Nest code imports injected classes as values, never with `import type`: decorator metadata needs the class. The lint rule that would rewrite the import is off for `apps/api/src`.
  - After changing compiler options in a tsconfig, run `vp test --clearCache`. Vitest 5 caches transforms and does not notice tsconfig changes.

## Review Focus

1. **No light flash on dark systems.** A first visit on a system set to dark shows dark from the first paint (inline boot script, Task 4). Playwright checks this in Task 9.
2. **Blocked browser storage.** In private mode or with storage blocked, settings fall back to the defaults and nothing throws. Covered by a unit test in Task 6.
3. **Unknown API paths.** An unknown `/api/...` path returns a JSON 404 and never the SPA's `index.html`, while a reload on `/einstellungen` returns the app. This must hold on both delivery paths: in the Docker image (Task 8 test, Task 9) and on Vercel (the routes test of the build output, Task 10c, and the smoke test after deploy).
4. **Database unreachable.** When Postgres is down or slow to answer, the app still serves its pages and `/api/health` answers 503 `degraded` instead of a 500 or a hanging request. A missing or malformed `DATABASE_URL` stops the start with a message that names the variable but never prints its value. Covered in Task 2.
5. **No external requests.** Loading the app makes no request to another host. Covered in Task 9.

---

### Task 1: Shared package

The workspace root, `tsconfig.base.json`, the quality gate and the hooks exist from plan 0. This task adds the first package.

**Files:**
- Modify: `.gitignore` (add `apps/web/public/app-icons/`, `apps/api/public/` and `*.tsbuildinfo`), `tsconfig.base.json` (`"customConditions": ["@wegweiser/source"]`), `package.json` (root script `build`), `vite.config.ts` (`test.projects`)
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/tsconfig.build.json`, `packages/shared/src/index.ts`, `packages/shared/src/api.ts`
- Test: `packages/shared/test/api.test.ts`

**Interfaces:**
- Produces:
  - `healthResponseSchema` (Zod) and its type `HealthResponse = { status: 'ok' | 'degraded'; db: 'ok' | 'error'; version: string }`
  - `apiErrorSchema` and its type `ApiError = { error: string }`
  - `API_PATHS = { health: '/api/health' } as const`
  - All exported from the package `@wegweiser/shared`.
- Package shape: `"type": "module"`, `"private": true`. It is compiled to `dist/` (ESM with declarations) by its `build` script, because Node does not strip types inside `node_modules` and the API runs it in production. `exports` is `{ ".": { "@wegweiser/source": "./src/index.ts", "types": "./dist/index.d.ts", "default": "./dist/index.js" } }`, in that order: TypeScript (through `customConditions`) and Vitest (through Vite's resolve conditions) read the source, so no test needs a build first; Node at runtime reads `dist/`. Relative imports inside the package end in `.js`. `"files": ["dist"]`, because Git ignores `dist/` and `pnpm deploy` (Task 8) would otherwise leave it out.
- Root scripts and config. The plan 0 scripts `check`, `check:catalog`, `cspell`, `test` (`vp test`) and `ci` stay.
  - New root script `build`: `pnpm -r --if-present run build`, which builds `shared` before its dependents. Later tasks add `gen` (Task 2), `lint:css` (Task 3) and `check:vite-plus` (Task 4).
  - `vite.config.ts` gets `test.projects`: `[{ test: { include: ['scripts/**/*.test.ts'], name: 'scripts' } }, 'packages/shared']`. The root `vp test` (and with it `pnpm test` and the `ci` script) runs every listed project. `apps/api` (Task 2) and `tools` (Task 3) join the list; `apps/web` (`ng test`) and `e2e` (Playwright) never do.
  - There is no `typecheck` script: `vp check` type-checks every package through its nearest `tsconfig.json`.

- [ ] **Step 1: Create the package files.** All dependencies `"catalog:"` (`zod`; dev: `vite-plus`, `typescript`). `tsconfig.json` extends `tsconfig.base.json`; `tsconfig.build.json` emits `src/` to `dist/`.
- [ ] **Step 2: Write the failing test** `packages/shared/test/api.test.ts`:

```ts
import { describe, expect, it } from 'vite-plus/test';
import { API_PATHS, apiErrorSchema, healthResponseSchema } from '../src/index.js';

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

it('keeps all api paths under /api', () => {
  for (const path of Object.values(API_PATHS)) expect(path.startsWith('/api/')).toBe(true);
});
```

- [ ] **Step 3: Run the test.** `pnpm install && pnpm --filter @wegweiser/shared test`. Expected: FAIL, because `../src/index.js` does not exist.
- [ ] **Step 4: Implement** the schemas and `API_PATHS` in `packages/shared/src/api.ts` and re-export them from `src/index.ts`. The package scripts are `build` (`tsc -p tsconfig.build.json`) and `test` (`vp test run`).
- [ ] **Step 5: Run the checks.** `pnpm --filter @wegweiser/shared test && pnpm --filter @wegweiser/shared build && vp test run && vp check --deny-warnings && pnpm check:catalog`. Expected: PASS, `packages/shared/dist/index.js` exists, and the root `vp test run` runs the `scripts` tests and the shared tests. Then add a deliberate type error to `src/api.ts` (`const wrong: number = 'x';`) and check that `vp check` reports it; remove it again. This proves that `vp check` type-checks package sources next to the root `tsconfig.json` (plan 0, R18).
- [ ] **Step 6: Commit.** `feat(shared): add health and error schemas`

### Task 2: NestJS API with health check and Postgres

**Files:**
- Create with the Nest CLI, then trim to what is listed: `apps/api/package.json`, `apps/api/nest-cli.json`, `apps/api/tsconfig.json`, `apps/api/tsconfig.build.json`; create `apps/api/vite.config.ts` instead of the generated Vitest configs
- Modify: `pnpm-workspace.yaml` (NestJS catalog lines, `typescript: ~6.0.x`), `.github/renovate.json` (`typescript` below 6.1), `vite.config.ts` (`apps/api` in `test.projects`, lint overrides for the API), `package.json` (root script `gen`, which also starts the `ci` script), `.github/workflows/ci.yml` (`gen` step before `vp check`)
- Create: `apps/api/src/main.ts`, `apps/api/src/configure-app.ts`, `apps/api/src/app.module.ts`, `apps/api/src/config.ts`, `apps/api/src/health/health.controller.ts`, `apps/api/src/common/api-exception.filter.ts`
- Create: `apps/api/src/db/schema.ts`, `apps/api/src/db/client.ts`, `apps/api/src/db/db.module.ts`, `apps/api/src/db/ping.ts`, `apps/api/src/db/migrate.ts`, `apps/api/drizzle.config.ts`, `apps/api/drizzle/` (baseline migration and journal)
- Create: `apps/api/scripts/write-version.ts`, `.env.example`; modify `.gitignore` (add `apps/api/src/version.ts`)
- Test: `apps/api/test/support/test-app.ts`, `apps/api/test/health.test.ts`, `apps/api/test/errors.test.ts`, `apps/api/test/config.test.ts`, `apps/api/test/migrate.test.ts`, `apps/api/test/write-version.test.ts`

**Interfaces:**
- Consumes: `healthResponseSchema`, `API_PATHS` and `ApiError` from `@wegweiser/shared`.
- Produces:
  - `readConfig(env: Record<string, string | undefined>, appVersion: string = BUILD_VERSION): AppConfig` in `config.ts`, with `AppConfig = { databaseUrl: string; appVersion: string; port: number; webDistDir: string | undefined }`. It reads `DATABASE_URL` (required, a `postgres://` or `postgresql://` URL), `PORT` (default `3000`) and `WEB_DIST_DIR` (optional), checked with a Zod schema. On invalid input it throws `Error('Invalid configuration: <NAMES>')`, listing the variable names and never a value.
  - The version is fixed at build time, the same way on Vercel and in Docker: `scripts/write-version.ts` writes the ignored file `src/version.ts` with `export const BUILD_VERSION = '<value>';`, taking `APP_VERSION` from the build environment or `dev`. It exports `formatVersionModule(version: string | undefined): string` and refuses any value outside `^[0-9A-Za-z._-]{1,40}$` with `Error('Invalid APP_VERSION')`.
  - `APP_CONFIG` injection token for `AppConfig`, provided in `AppModule` from `readConfig(process.env)`.
  - `type Db = PgDatabase<PgQueryResultHKT, typeof schema>` in `db/client.ts`. Both the node-postgres and the PGlite database extend this type, so production and tests share it.
  - `DB` injection token and `createDb(databaseUrl: string): Db` in `db/client.ts`: a node-postgres `Pool` on the pooled Neon URL with `connectionTimeoutMillis: 5000`, `idleTimeoutMillis: 5000` and `max: 5`. Vercel's `attachDatabasePool` is left out on purpose, because it would put `@vercel/functions` into `src/`; with Neon's pooler and a handful of users the short idle timeout is enough. `DbModule` (global) provides `DB` from `APP_CONFIG`.
  - `pingDb(db: Db): Promise<boolean>` in `db/ping.ts`.
  - `MIGRATIONS_FOLDER` (absolute path of `apps/api/drizzle`) and `migrateDatabase(databaseUrl: string): Promise<void>` (`migrate` from `drizzle-orm/node-postgres/migrator` with `migrationsFolder`) in `db/migrate.ts`. Run directly (`node dist/db/migrate.js`, detected with `import.meta.main`), it migrates `readConfig(process.env).databaseUrl` and exits 0, or prints the error and exits 1.
  - `configureApp(app: INestApplication): void` in `configure-app.ts`: global prefix `api`, `helmet({ contentSecurityPolicy: false })` (the CSP arrives in 1b), `app.useGlobalPipes(new StandardSchemaValidationPipe())`, the global `ApiExceptionFilter`, shutdown hooks.
  - `main.ts`: creates the app from `AppModule`, calls `configureApp`, listens on `config.port`. It is both the Vercel entrypoint and the Docker start file.
  - `GET /api/health` (path from `API_PATHS.health`):
    - returns 200 `{ status: 'ok', db: 'ok', version }`
    - returns 503 `{ status: 'degraded', db: 'error', version }` when the database fails or does not answer within 3 seconds
  - `ApiExceptionFilter` (catches everything):
    - 404 → `{ error: 'not_found' }`
    - 400 (also from the validation pipe, whose message lists the failing fields) → `{ error: 'invalid_request' }`, without the field messages, so no input is echoed
    - any other `HttpException` → its status with `{ error: 'request_failed' }`
    - anything else → 500 `{ error: 'internal_error' }`, logged with Nest's `Logger`
  - Every `/api` response carries helmet's headers and no `x-powered-by`.
  - `createTestApp(options?: { db?: Db; controllers?: Type[]; config?: Partial<AppConfig> }): Promise<INestApplication>` in `test/support/test-app.ts`: builds `AppModule` with `Test.createTestingModule`, overrides `DB` (default: a fresh in-memory PGlite database, migrated from `MIGRATIONS_FOLDER`) and `APP_CONFIG` (default `{ databaseUrl: 'postgres://unused', appVersion: 'test', port: 0, webDistDir: undefined }`), adds the extra controllers, calls `configureApp` and `init()`.
- Package scripts:
  - `gen`: `node scripts/write-version.ts`, called from `prebuild`, `predev` and `pretest`
  - `build`: `nest build` (outputs `dist/main.js` and `dist/db/migrate.js`)
  - `dev`: `nest start --watch`, with the root `.env` loaded by Node's `--env-file-if-exists` (no dotenv dependency)
  - `start`: `node dist/main.js`
  - `test`: `vp test run`
  - `db:generate`: `drizzle-kit generate`
  - `db:migrate`: `node dist/db/migrate.js`
- Root script `gen`: `pnpm -r --if-present run gen`. `vp check` type-checks `apps/api/src`, which imports the generated, ignored `src/version.ts`, so `gen` has to run before `vp check` on a fresh checkout. The root `ci` script and the `check` job of `ci.yml` run it first; the README setup (Task 10) runs it after `pnpm install`.
- `.env.example` lists `DATABASE_URL=postgres://wegweiser:wegweiser@localhost:5432/wegweiser` (the local Compose database from Task 8), `PORT`, `WEB_DIST_DIR`, and `APP_VERSION` with the comment that it is read at build time only.

- [ ] **Step 1: Generate and trim the app** as the decision record's section "`apps/api`" says.
  - Generate with `pnpm dlx @nestjs/cli@latest new api --directory apps/api --package-manager pnpm --skip-git --skip-install --strict`. Nest CLI 12 writes an ESM app; keep that (`"type": "module"`, `module` and `moduleResolution` `nodenext`, relative imports ending in `.js`).
  - Delete what the record lists: the generated oxlint and Prettier files, `.gitattributes`, `AGENTS.md`, `CLAUDE.md`, `README.md`, both `vitest.config*.ts` and the sample specs. Remove the `@nestjs/observe` wiring and the dependencies and scripts the record names, and the sample controller and service.
  - `package.json` starts from the record's version. Add `@wegweiser/shared` (`workspace:*`) and this task's dependencies, all `"catalog:"`: `zod`, `helmet`, `drizzle-orm` and `pg`; as dev dependencies `drizzle-kit`, `@electric-sql/pglite`, `@types/pg`, `supertest` and `@types/supertest`. Add `"files": ["dist", "drizzle"]`.
  - Catalog: add the record's NestJS lines and change `typescript` to `~6.0.x` (the newest 6.0 patch) with the record's comment. `.github/renovate.json` gets a package rule with `allowedVersions: "<6.1"` for `typescript`, so Renovate does not propose 7.
  - `tsconfig.json` as generated, with `"types": ["node"]` and `"customConditions": ["@wegweiser/source"]`, so `vp check` reads `@wegweiser/shared` from its source. `tsconfig.build.json` sets `"customConditions": []`: the Nest build reads the built `dist/` of `@wegweiser/shared`, because compiling the package's source would put files outside `rootDir`.
  - `vite.config.ts` as in the record (`test.include: ['test/**/*.test.ts']`), plus the resolve condition `@wegweiser/source` next to Vite's default conditions for the environment the tests run in, so the tests read `@wegweiser/shared` from its source without a build.
  - Root `vite.config.ts`: add `'apps/api'` to `test.projects` and the record's lint overrides for the API: `apps/api/src/**/*.ts` (`typescript/consistent-type-imports` off, `typescript/prefer-readonly-parameter-types` without parameter properties) and `apps/*/src/main.ts` (`node/no-top-level-await` off).
  - Run `pnpm install` from the root. `pnpm why vitest` and `pnpm why typescript` show one version each.
- [ ] **Step 2: Write the failing tests.**

```ts
// apps/api/test/health.test.ts
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { API_PATHS, healthResponseSchema } from '@wegweiser/shared';
import type { Db } from '../src/db/client.js';
import { createTestApp } from './support/test-app.js';

let app: INestApplication;
afterEach(async () => app?.close());

describe('GET /api/health', () => {
  it('reports ok when the database answers', async () => {
    app = await createTestApp();
    const res = await request(app.getHttpServer()).get(API_PATHS.health);
    expect(res.status).toBe(200);
    expect(healthResponseSchema.parse(res.body)).toEqual({ status: 'ok', db: 'ok', version: 'test' });
  });

  it('reports degraded with 503 when the database fails', async () => {
    const brokenDb = { execute: () => Promise.reject(new Error('down')) } as unknown as Db;
    app = await createTestApp({ db: brokenDb });
    const res = await request(app.getHttpServer()).get(API_PATHS.health);
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', db: 'error', version: 'test' });
  });

  it('reports degraded when the database does not answer in time', async () => {
    const hangingDb = { execute: () => new Promise(() => {}) } as unknown as Db;
    app = await createTestApp({ db: hangingDb });
    const res = await request(app.getHttpServer()).get(API_PATHS.health).timeout(5000);
    expect(res.status).toBe(503);
  });

  it('sets secure headers', async () => {
    app = await createTestApp();
    const res = await request(app.getHttpServer()).get(API_PATHS.health);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
```

  - `errors.test.ts` registers a test-only `ProbeController` (`@Controller('probe')`: `GET fail` throws `new Error('boom')`, `POST echo` takes `@Body({ schema: z.object({ name: z.string().min(1) }) })` and returns it):
    - "answers unknown api paths with a JSON 404": `GET /api/does-not-exist` gives 404, `content-type` contains `application/json`, body `{ error: 'not_found' }`.
    - "rejects an invalid body with a JSON 400": `POST /api/probe/echo` with `{ name: '' }` gives 400 with exactly the body `{ error: 'invalid_request' }`.
    - "accepts a valid body": `{ name: 'Beispiel' }` gives 201 `{ name: 'Beispiel' }`.
    - "hides internal errors": `GET /api/probe/fail` gives 500 `{ error: 'internal_error' }`, and the body does not contain `boom`.
  - `config.test.ts`:
    - "reads a complete configuration": `readConfig({ DATABASE_URL: 'postgres://u:p@h:5432/d', PORT: '8080', WEB_DIST_DIR: '/app/web' }, 'abc1234')` equals `{ databaseUrl: 'postgres://u:p@h:5432/d', appVersion: 'abc1234', port: 8080, webDistDir: '/app/web' }`.
    - "uses defaults": with only `DATABASE_URL`, `port` is `3000` and `webDistDir` is `undefined`.
    - "names a missing variable": `readConfig({})` throws a message containing `DATABASE_URL`.
    - "never prints the value": `readConfig({ DATABASE_URL: 'mysql://u:secret@h/d' })` throws, and the message does not contain `secret`.
  - `migrate.test.ts`, "applies the migrations to an empty database": a fresh PGlite database migrated from `MIGRATIONS_FOLDER` with `drizzle-orm/pglite/migrator` has one row in `drizzle.__drizzle_migrations`.
  - `write-version.test.ts`:
    - "writes the given version": `formatVersionModule('abc1234')` contains `export const BUILD_VERSION = 'abc1234';`.
    - "defaults to dev": `formatVersionModule(undefined)` contains `'dev'`.
    - "refuses unsafe values": `formatVersionModule("x'; process.exit(1); '")` throws `Invalid APP_VERSION`.
- [ ] **Step 3: Run the tests.** `pnpm --filter @wegweiser/api test`. Expected: FAIL, because the modules do not exist.
- [ ] **Step 4: Implement the API.**
  - `schema.ts` is empty except for a comment: the tables arrive in 1b.
  - Create the baseline migration with `pnpm --filter @wegweiser/api exec drizzle-kit generate --custom --name=baseline`: an empty SQL file plus the journal, so the migrator has a journal from day one. `drizzle.config.ts`: dialect `postgresql`, schema `src/db/schema.ts`, out `drizzle`, credentials from `DATABASE_URL`.
  - `pingDb` runs ``db.execute(sql`select 1`)`` and returns `false` on any thrown error; the health controller races it against a 3-second timer and sets the status through the response object in passthrough mode.
  - `MIGRATIONS_FOLDER` resolves `../../drizzle` relative to `import.meta.dirname`, which works for the compiled `dist/db/migrate.js` and for `src/db/migrate.ts` in tests alike (both sit two levels below `apps/api`). The `"files"` entry from Step 1 makes `pnpm deploy` (Task 8) ship both.
  - Add the root script `gen`, put `pnpm run gen &&` in front of the root `ci` script, and add a step `pnpm run gen` before "Format, lint and types" in the `check` job of `ci.yml`.
- [ ] **Step 5: Run the tests again.**
  - `rm -rf packages/shared/dist && pnpm --filter @wegweiser/api test`. Expected: PASS without a build of `shared`, which proves the source condition.
  - `pnpm --filter @wegweiser/shared build && pnpm --filter @wegweiser/api build && vp test run && vp check --deny-warnings`. Expected: PASS, and `apps/api/dist/main.js` and `apps/api/dist/db/migrate.js` exist.
  - Add a deliberate type error to `src/config.ts` and check that `vp check` reports it; remove it again.
- [ ] **Step 6: Commit.** `feat(api): add nestjs api with health check and postgres`

### Task 3: Design tooling and style guard

**Files:**
- Create: `tools/package.json` (`@wegweiser/tools`; script `test`: `vp test run`; dev dependencies `vite-plus`, `typescript`, `@types/node`, `stylelint`, `@resvg/resvg-js`), `tools/tsconfig.json` (extends `tsconfig.base.json`)
- Create: `tools/src/sprite.ts`, `tools/src/sync-design.ts`, `tools/src/app-icons.ts`, `tools/stylelint.config.mjs`
- Modify: `pnpm-workspace.yaml` (catalog: `stylelint`, `@resvg/resvg-js`), `vite.config.ts` (`tools` in `test.projects`, a `staged` entry for CSS)
- Test: `tools/test/sprite.test.ts`, `tools/test/sync-design.test.ts`, `tools/test/app-icons.test.ts`, `tools/test/stylelint.test.ts`

**Interfaces:**
- Produces:
  - `buildSprite(icons: { name: string; svg: string }[]): string`
  - `syncDesign(sourceDir: string, webDir: string): Promise<string[]>`, which returns the written paths relative to `webDir`
  - `renderAppIcons(svg: string, outDir: string): Promise<void>`, which writes `icon-32.png`, `icon-180.png`, `icon-192.png` and `icon-512.png`
  - The shared Stylelint config `tools/stylelint.config.mjs`
- CLI entry points, run with Node 26 type stripping:
  - `node tools/src/sync-design.ts`: always syncs from the git-ignored `design/` folder (no argument), target `apps/web`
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
  - Add `'tools'` to `test.projects` and the entry `'apps/web/src/app/**/*.css': 'pnpm --filter @wegweiser/tools exec stylelint --config stylelint.config.mjs'` to the `staged` block of `vite.config.ts`, so the hook enforces the token rule too (the same pattern as the decision record's ESLint entry). The `design/` copies and `app-tokens.css` sit in `apps/web/src/design/` and are not matched.
- [ ] **Step 4: Run the tests again.** `pnpm --filter @wegweiser/tools test && vp test run && vp check --deny-warnings`. Expected: PASS.
- [ ] **Step 5: Commit.** `build(tools): add design sync, icon sprite, app icons and style guard`

### Task 4: Angular app with the design system

**Files:**
- Create via the CLI: `apps/web/` with `angular.json`, `src/main.ts`, `src/app/app.ts`, `src/app/app.html`, `src/app/app.config.ts`, `src/app/app.routes.ts`
- Create from the decision record: `apps/web/eslint.config.js`, `scripts/check-vite-plus-versions.ts`
- Create: `apps/web/src/design/app-tokens.css`, `apps/web/src/styles.css`, `apps/web/public/manifest.webmanifest`
- Modify: `pnpm-workspace.yaml` (Angular, ESLint and Vitest catalog lines, `vite-plus` pinned exactly, `overrides`, `allowBuilds`), `package.json` (root dev dependencies `@angular-eslint/eslint-plugin` and `@vitest/coverage-v8`, scripts `check:vite-plus` and `lint:css`), `vite.config.ts` (`angular-html` association, Angular lint plugin and overrides, `staged` entry for templates), `.openidea/settings.toml`, `.changeset/config.json`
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
    - `start` (`ng serve`)
    - `build` (`ng build`), which outputs `dist/web/browser`
    - `test` (`ng test --watch=false`)
    - `lint:templates` (`eslint`, the templates only)
    - `lint:css` (`stylelint "src/app/**/*.css" --config ../../tools/stylelint.config.mjs`), with the root script `lint:css` (`pnpm -r --if-present run lint:css`)
    - `prebuild` and `prestart` (`node ../../tools/src/app-icons.ts`)
  - Security headers for the static files come from one source, `SECURITY_HEADERS` in `apps/api/src/security-headers.ts` (Task 10c): the app sends them in the Docker image (Task 8), and the output builder writes them into the routes of `.vercel/output/config.json` for Vercel's CDN.

- [ ] **Step 1: Generate the app** as the decision record's section "`apps/web`" says.
  - Run `pnpm dlx @angular/cli@latest new web --directory apps/web --style css --routing --ssr false --skip-git --skip-install --package-manager pnpm --interactive=false --ai-config=none`. Keep the CLI defaults: standalone, zoneless, Vitest test runner.
  - Delete the files the record lists (the nested `pnpm-workspace.yaml`, `.prettierrc`, `.editorconfig`, `.gitignore`, `.vscode/`, `README.md`), and remove `prettier` and the `packageManager` field. Take `package.json`, `tsconfig.spec.json` (`"types": []`) and `eslint.config.js` from the record; add `stylelint` as a dev dependency for `lint:css`. `angular.json`, `tsconfig.json` and `tsconfig.app.json` stay as generated. Rewrite the generated `app.spec.ts` to the framework rules (imports from `vite-plus/test`, `assert` instead of a type assertion).
  - Copy the record's root lines:
    - `pnpm-workspace.yaml`: the catalog entries for Angular, angular-eslint, ESLint, typescript-eslint, jsdom, `vite`, `vitest`, `@vitest/coverage-v8` and `vite-plus` (now exact), the `overrides` and the four `allowBuilds` entries
    - `package.json`: the dev dependencies `@angular-eslint/eslint-plugin` and `@vitest/coverage-v8`, the script `check:vite-plus` and the file `scripts/check-vite-plus-versions.ts`
    - `vite.config.ts`: the `angular-html` association in `fmt`, the `angular` entry in `jsPlugins`, the two `apps/web/src/**/*.ts` overrides (Angular rules, `vitest/consistent-test-filename` for `*.spec.ts`) and the `staged` entry for `apps/web/src/**/*.html`. `test.projects` keeps `apps/web` out: `ng test` runs its specs.
    - Take the newest stable versions at the time, except the pins in the Global Constraints.
  - `.openidea/settings.toml`: add `"html"` and `"css"` to the languages of the `oxfmt-vite-plus` server, so templates and styles format on save.
  - Run `pnpm install` from the root. Then `pnpm check:vite-plus` passes, and `pnpm why vite` and `pnpm why vitest` show one version each.
  - Add `"fixed": [["@wegweiser/api", "@wegweiser/web"]]` to `.changeset/config.json` and a changeset `.changeset/skeleton.md` (`minor` for both packages, summary "Add the app skeleton").
- [ ] **Step 2: Copy the design system.** Run `node tools/src/sync-design.ts`. `app-tokens.css` defines `--logo-min-w: 15rem;`, which is at least 240 px at any root size.
- [ ] **Step 3: Write the failing test** `app.spec.ts`: "renders the WEGweiser wordmark". The element `.wg-wordmark` has text `WEGweiser`, and `.wg-wordmark__weiser` has text `weiser`. The `lang` attribute lives in `index.html`, so Playwright checks it in Task 9.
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
- [ ] **Step 8: Run all checks.** `pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run build && pnpm --filter @wegweiser/web run lint:templates && pnpm run lint:css && pnpm check:vite-plus && vp check --deny-warnings`. Expected: PASS, and `apps/web/dist/web/browser/index.html` exists.
- [ ] **Step 9: Prove the three gates with deliberate errors**, each removed again afterwards:
  - a type error in `app.ts` fails `vp check`
  - `@if (x == 'y')` in `app.html` fails `lint:templates`
  - `{{ title().missing }}` in `app.html` fails `ng build` (`vp check` does not type-check templates)
- [ ] **Step 10: Commit.** `feat(web): add angular app with design system, boot theme script and manifest`

### Task 5: UI primitives with Storybook and component tests

**Files:**
- Create: `apps/web/src/app/ui/icon.ts`, `apps/web/src/app/ui/icon-names.ts`, `apps/web/src/app/ui/wordmark.ts`, `apps/web/src/app/ui/status-chip.ts`, `apps/web/src/app/ui/weg-logo.ts`, `apps/web/src/app/ui/status.ts`, and next to each component its template (`icon.html`, `wordmark.html`, `status-chip.html`, `weg-logo.html`)
- Test: `tools/test/icon-names.test.ts`
- Create: `apps/web/.storybook/main.ts`, `apps/web/.storybook/preview.ts`, `apps/web/.storybook/vitest.setup.ts`, `apps/web/vitest.storybook.config.ts`
- Modify: `pnpm-workspace.yaml` (Storybook catalog lines), `.github/renovate.json` (`@vitest/browser-playwright` in the group "vite-plus toolchain"), `scripts/check-vite-plus-versions.ts` (one more expectation)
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
  - Script `test:stories`: `vp test run --config vitest.storybook.config.ts`. It runs two projects, `stories-light` and `stories-dark`.
  - Script `storybook`: `storybook dev -p 6006`.
  - Script `build-storybook`.

- [ ] **Step 1: Set up Storybook 11.**
  - Run `pnpm dlx storybook@latest init` in `apps/web` and choose `@storybook/angular-vite`.
  - Keep `storybook`, `@storybook/angular-vite` with its peer `@analogjs/vite-plugin-angular`, `@storybook/addon-a11y`, `@storybook/addon-vitest` and `@vitest/browser-playwright`. Remove whatever else `init` adds (onboarding, docs or Chromatic addons, an ESLint plugin, sample stories), so only these remain to maintain.
  - Move every version into the catalog. `@vitest/browser-playwright` takes the exact version of the `vitest` entry (Vite+ declares it as a peer at that version). It joins the Renovate group "vite-plus toolchain" and gets an expectation in `scripts/check-vite-plus-versions.ts` (resolved from `apps/web`, version of `vitest`).
  - `vitest.storybook.config.ts` imports `defineConfig` from `vite-plus`.
  - Check before any story exists: `pnpm check:vite-plus` passes, `pnpm why vite` and `pnpm why vitest` show one version each, and `test:stories` starts Chromium and finds no tests. If Storybook 11 does not run under Vite+ with the overrides, **stop and ask Alex**.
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
- [ ] **Step 4: Implement** the four components and `status.ts`. Each is a standalone component with `ChangeDetectionStrategy.OnPush`, signal inputs and a `templateUrl`.
- [ ] **Step 5: Run all checks again.** `pnpm --filter @wegweiser/web run test:stories && pnpm --filter @wegweiser/web run lint:templates && pnpm run lint:css && vp check --deny-warnings`. Expected: PASS in both projects, with no axe violations.
- [ ] **Step 6: Commit.** `feat(web): add icon, wordmark, status chip and logo with storybook tests`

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
- [ ] **Step 7: Commit.** `feat(web): add per-device theme and text size settings`

### Task 7: App shell, routing and typed API client

**Files:**
- Create: `apps/web/src/app/shell/shell.ts`, `apps/web/src/app/shell/shell.html`, `apps/web/src/app/shell/shell.css`, `apps/web/src/app/shell/nav-items.ts`
- Create: `apps/web/src/app/pages/overview-page.ts`, `apps/web/src/app/pages/overview-page.html`, `apps/web/src/app/pages/not-found-page.ts`, `apps/web/src/app/pages/not-found-page.html`
- Create: `apps/web/src/app/api/app-version.ts`, `apps/web/src/app/weg-identity.ts`, `apps/web/proxy.conf.json`
- Modify: `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.ts`, `apps/web/src/app/app.config.ts` (`provideHttpClient(withFetch())`), `apps/web/package.json` (`@wegweiser/shared` as `workspace:*`, script `gen`), `apps/web/tsconfig.json` (`customConditions`), `apps/web/angular.json` (dev server proxy)
- Test: `apps/web/src/app/api/app-version.spec.ts`, `apps/web/src/app/shell/shell.stories.ts`

**Interfaces:**
- Consumes:
  - `healthResponseSchema`, `HealthResponse` and `API_PATHS` (Task 1)
  - `IconComponent`, `WordmarkComponent`, `WegLogoComponent` (Task 5)
  - `SettingsPage` (Task 6)
- Produces:
  - The typed client rule for every later stage: the web app reads the API only with Angular's `httpResource` (or `HttpClient` for writes), the URL from `API_PATHS` and the response parsed with the shared schema (`parse: schema.parse`). No response is used unparsed.
  - `AppVersion`, root injectable:
    - `version: Signal<string | null>`, loaded once with `httpResource(() => API_PATHS.health, { parse: healthResponseSchema.parse })`
    - on network errors, error statuses (including the 503 of a degraded health check) and parse errors the value is `null`, and nothing throws
  - `WEG_IDENTITY: { address: string; contactEmail: string; logoAlt: string }` in `weg-identity.ts`. In 1a it holds invented example values (`Musterstraße 1, 12345 Musterstadt`, `beirat@example.org`, `Logo der WEG Musterstraße 1`), because the repository is public. Where the real values live is decided before the first deploy (#44). `WegLogoComponent` (Task 5) imports it too.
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
  - `proxy.conf.json`: `/api` to `http://localhost:3000`, so `ng serve` and `nest start --watch` work together in development.

- [ ] **Step 1: Write the failing test** `app-version.spec.ts`, with `provideHttpClient()` and `provideHttpClientTesting()`, answering through `HttpTestingController.expectOne(API_PATHS.health)`:
  - "exposes the version from the health endpoint": flush `{ status: 'ok', db: 'ok', version: 'abc1234' }`. After `await TestBed.inject(ApplicationRef).whenStable()`, `version() === 'abc1234'`.
  - "is null when the request fails": flush with status 503, and `version() === null`.
  - "is null when the body does not match the schema": the body is `{ foo: 1 }`, and `version() === null`.
- [ ] **Step 2: Write the failing story** `shell.stories.ts`:
  - It renders the shell with the router (`provideRouter` with the real routes) and a stubbed `AppVersion`.
  - `play` asserts:
    - the first `Tab` focuses the link `Zum Inhalt springen`
    - `canvas.getByRole('navigation', { name: 'Hauptnavigation' })` contains the links `Übersicht` and `Einstellungen`
    - the active link has `aria-current="page"`
    - the footer shows `Version abc1234`
- [ ] **Step 3: Run the tests.** `pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run test:stories`. Expected: FAIL.
- [ ] **Step 4: Implement** `AppVersion`, the shell, the pages, the routes and the proxy.
  - `apps/web/tsconfig.json` gets `"customConditions": ["@wegweiser/source"]`, so `vp check` and the Angular compiler read `@wegweiser/shared` from its source. If `ng test`, `test:stories` or `ng build` still need `packages/shared/dist` (check with the folder removed), map `@wegweiser/shared` to `../../packages/shared/src/index.ts` via `paths` as well (decision record, open points).
  - Add a web script `gen` (`node ../../tools/src/app-icons.ts`), and call it from `prestart`, `prebuild`, `pretest` and `pretest:stories`. This replaces the Task 4 `prebuild`/`prestart` hooks, so no web command ever sees missing icons. The root `gen` script (Task 2) now runs it too.
- [ ] **Step 5: Run all checks.** `rm -rf packages/shared/dist && pnpm --filter @wegweiser/web test && pnpm --filter @wegweiser/web run test:stories && pnpm --filter @wegweiser/web run build && pnpm --filter @wegweiser/web run lint:templates && vp check --deny-warnings`. Expected: PASS without a build of `shared`.
- [ ] **Step 6: Commit.** `feat(web): add app shell, routes and typed api client`

### Task 8: Docker image

**Files:**
- Create: `Dockerfile`, `.dockerignore`, `compose.yaml`
- Modify: `apps/api/src/app.module.ts` (serve the web build when `WEB_DIST_DIR` is set)
- Test: `apps/api/test/web-serving.test.ts`

**Interfaces:**
- Consumes: `createTestApp` and `AppConfig` (Task 2), the web build (Task 4).
- Produces:
  - When `webDistDir` is set, `AppModule` imports `ServeStaticModule.forRoot({ rootPath: webDistDir, exclude: ['/api/{*path}'] })`, so every non-API path without a file returns `index.html`, and `/api/*` keeps the JSON 404 from Task 2. When it is unset (Vercel, tests), nothing is served from disk.
  - The image `wegweiser` (local tag `wegweiser:local`):
    - build stage on `node:26-alpine` (pinned by digest): installs pnpm at the version in the root `packageManager` field (Node 26 no longer ships Corepack), sets `ENV VP_GIT_HOOKS=0` as `ci.yml` does (the root `prepare` script runs `vp config`, and the image needs no Git hooks), `pnpm install --frozen-lockfile`, `pnpm run build`, then `pnpm deploy --filter @wegweiser/api --prod /out/api` (set `injectWorkspacePackages: true` in `pnpm-workspace.yaml` if the installed pnpm requires it for `deploy`)
    - `ARG APP_VERSION=dev` is set as `ENV` in the build stage before `pnpm run build`, so `write-version.ts` bakes it in
    - runtime stage on the same base: `/app/api` (the deployed package with `dist/` and `drizzle/`) and `/app/web` (the Angular `browser` output), `USER node`, `ENV NODE_ENV=production PORT=8080 WEB_DIST_DIR=/app/web`, `EXPOSE 8080`
    - `HEALTHCHECK` with `node -e "fetch('http://localhost:8080/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"`
    - `CMD`: `node dist/db/migrate.js && node dist/main.js` in `/app/api` (a single instance migrates before it starts; Vercel migrates in the deploy workflow instead)
  - `compose.yaml`:
    - service `db`: `postgres:18-alpine` (pinned by digest), user, password and database `wegweiser`, port `5432:5432`, health check `pg_isready -U wegweiser`
    - service `app`: built from `Dockerfile`, `depends_on: db` with `condition: service_healthy`, `DATABASE_URL=postgres://wegweiser:wegweiser@db:5432/wegweiser`, port `8080:8080`
    - `docker compose up db` is also the local database for `pnpm --filter @wegweiser/api dev`.
  - `.dockerignore`: `node_modules`, `**/dist`, `.angular`, `.git`, `design`, `.env*`, `coverage`, `test-results`, `playwright-report`, `storybook-static`.

- [ ] **Step 1: Write the failing test** `web-serving.test.ts`. It builds a temp directory with `index.html` (containing `<p>web-marker</p>`) and `app.js`, and creates the app with `createTestApp({ config: { webDistDir: dir } })`:
  - "serves index.html for a deep link": `GET /einstellungen` gives 200, `content-type` contains `text/html`, body contains `web-marker`.
  - "serves static files": `GET /app.js` gives 200.
  - "keeps the JSON 404 for unknown api paths": `GET /api/nope` gives 404 `{ error: 'not_found' }`.
  - "sends security headers with static files": `GET /` has `x-content-type-options: nosniff`.
  - "serves no files without WEB_DIST_DIR": with the default test config, `GET /` gives 404 `{ error: 'not_found' }`.
- [ ] **Step 2: Run the test.** `pnpm --filter @wegweiser/api test`. Expected: FAIL in the first four cases.
- [ ] **Step 3: Implement** the static serving in `app.module.ts` (add `@nestjs/serve-static` to the catalog). helmet from `configureApp` must also cover the static responses; if `ServeStaticModule` registers its middleware before helmet, move helmet into a Nest middleware applied to all routes.
- [ ] **Step 4: Run the test again.** Expected: PASS.
- [ ] **Step 5: Write `Dockerfile`, `.dockerignore` and `compose.yaml`** as above. Take the digests from `docker buildx imagetools inspect node:26-alpine` and `postgres:18-alpine`.
- [ ] **Step 6: Check the image.**
  - `docker compose up --build --wait`. Expected: both services healthy. This is the first `ng build` on Linux with musl. If it fails because one of the four packages denied in `allowBuilds` has no prebuilt binary for it, **stop and ask Alex** (a Debian-based `node:26-slim` image, or an allowed build script; decision record, open points).
  - `curl -s localhost:8080/api/health` gives `{"status":"ok","db":"ok","version":"dev"}`; `curl -s localhost:8080/einstellungen` contains `<app-root`; `curl -s localhost:8080/api/nope` gives `{"error":"not_found"}`.
  - `docker compose exec app id -u` does not print `0`.
  - `docker compose down -v`.
- [ ] **Step 7: Commit.** `build(docker): add docker image that serves api and web`

### Task 9: End-to-end tests with Playwright

**Files:**
- Create: `e2e/package.json` (`@wegweiser/e2e`, depends on `@wegweiser/shared` as `workspace:*` for the schema checks; dev dependencies `@playwright/test`, `@axe-core/playwright`, `typescript`, `@types/node`), `e2e/playwright.config.ts`, `e2e/tsconfig.json` (extends `tsconfig.base.json`). `vp check` reads `@wegweiser/shared` from its source; Playwright loads it from `dist/` at run time, so `shared` is built before `test:e2e`.
- Test: `e2e/tests/shell.spec.ts`, `e2e/tests/settings.spec.ts`, `e2e/tests/a11y.spec.ts`, `e2e/tests/platform.spec.ts`

**Interfaces:**
- Consumes: everything above, served by the Docker Compose stack from Task 8 on port 8080.
- Produces: the script `test:e2e` (`playwright test`), used by CI and by the deploy workflow.

- [ ] **Step 1: Write `playwright.config.ts`.**
  - `webServer` (set only when `BASE_URL` is unset):
    - `command`: `docker compose up --build` with `cwd: '..'` (the repository root), in the foreground, so Playwright stops it
    - `url`: `http://localhost:8080/api/health`
    - `timeout`: 300 000 ms (the first image build is slow)
    - `gracefulShutdown`: `{ signal: 'SIGTERM', timeout: 15000 }`
    - `reuseExistingServer: !process.env.CI`
  - `use.baseURL`: `process.env.BASE_URL ?? 'http://localhost:8080'`. The same tests run against the deployed app (Task 10).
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
    - "health reports ok" `@smoke`: `request.get('/api/health')`, status 200, body matches `healthResponseSchema` with `status: 'ok'`; when `EXPECTED_VERSION` is set, `version` equals it (proves the new build is live).
    - "static files carry security headers" `@smoke`: the response of `page.goto('/')` has `x-content-type-options: nosniff`.
- [ ] **Step 3: Run the tests.** `pnpm --filter @wegweiser/shared build && pnpm --filter @wegweiser/e2e exec playwright install chromium && pnpm --filter @wegweiser/e2e run test:e2e`. Expected: FAIL only where behavior is missing. Fix the app code, never by weakening a test. Then all tests PASS in both projects.
- [ ] **Step 4: Lint the tests.** `vp check --deny-warnings`. If the Vitest rules of `@mheob/oxlint-config` flag the Playwright specs (as they flag `*.spec.ts` in `apps/web`), add a root `lint.overrides` entry for `e2e/**/*.ts` that switches off the Vitest rules there; Playwright is not Vitest. Expected: PASS.
- [ ] **Step 5: Commit.** `test(e2e): add playwright tests for shell, settings, a11y and platform`

### Task 10: Vercel, CI jobs, deploy and README

**Files:**
- Create: `apps/api/vercel.json`, `.github/workflows/deploy.yml`, `.github/workflows/storybook.yml`
- Create: `apps/web/src/design/fonts/OFL-EBGaramond.txt`, `apps/web/src/design/fonts/OFL-Lato.txt`. Both fonts are under the SIL Open Font License, which requires the license text next to redistributed font files, and a public repository redistributes them.
- Modify: `.github/workflows/ci.yml` (`check` job extended, `sonar` job moved into the new job `test`, new jobs `build` and `e2e`), `scripts/workflows.test.ts` (from plan 0), `vite.config.ts` (`lcov` coverage reporter), `package.json` (root script `ci` extended, catalog dev dependency `vercel`), `apps/api/package.json` (script `vercel-build`), `sonar-project.properties` (sources, tests, coverage report paths), `README.md`, `.github/CONTRIBUTING.md`, `docs/agents/tooling.md`, `docs/agents/testing.md`
- Test: `apps/api/test/vercel-config.test.ts`

**Interfaces:**
- Consumes: all package scripts above, and the prerequisites from Alex.
- Produces:
  - `apps/api/vercel.json`:
    - `"regions": ["fra1"]`
    - `"buildCommand": "pnpm run vercel-build"`; the api script `vercel-build` builds the workspace (`pnpm --dir ../.. run build`) and copies `apps/web/dist/web/browser/` into `apps/api/public/`, where Vercel's CDN serves it
    - `"rewrites": [{ "source": "/((?!api(?:/|$)).*)", "destination": "/index.html" }]`: Vercel checks the filesystem before rewrites, so a path that is neither a file nor `/api` or below gets the SPA
    - `"headers"` for `/(.*)`: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`
    - `"git": { "deploymentEnabled": false }`, so nothing deploys around the workflows even if someone connects the repository
  - The root script `ci` from plan 0 (`vp check --deny-warnings`, `check:catalog`, `cspell`, `vp test run`, with `gen` in front since Task 2) is extended so it runs, in order: `gen`, `vp check --deny-warnings`, `check:catalog`, `check:vite-plus`, `cspell`, `lint:css`, the web `lint:templates`, `vp test run`, the web `test`, `build`, the web `test:stories` and `test:e2e`. The jobs of `ci.yml` run the same commands, so a local `pnpm run ci` reproduces them. It leaves out the steps that need the network or the pull request (`cve`, Commitlint), which stay in the `check` job.
  - `ci.yml` (extends the file from plan 0; every new job uses its pinned actions, the `setup-vp` step, `persist-credentials: false` and the top-level `permissions: contents: read`):
    - job `check`: keeps its steps (Task 2 put `gen` before "Format, lint and types") and adds `check:vite-plus`, `lint:css` and the web `lint:templates`. Its "Unit tests" step moves to `test`, as its comment says.
    - job `test`: `gen`; `vp test run --coverage` (scripts, shared, tools, api) and the web `test` with `--coverage`, both with the `lcov` reporter; then `pnpm --filter @wegweiser/web exec playwright install --with-deps chromium` and the web `test:stories`. Last comes the SonarQube scan, which moves here from plan 0's `sonar` job together with its condition (pushes and same-repository pull requests only), `fetch-depth: 0` and the `SONAR_TOKEN` secret; the `sonar` job is removed.
    - job `build`: `build` (shared, web, api). This is the first `ng build` on Linux with glibc, which shows that the four denied build scripts are not needed there either.
    - job `e2e`: `pnpm --filter @wegweiser/shared build`, `pnpm --filter @wegweiser/e2e exec playwright install --with-deps chromium`, then `test:e2e`, which builds the Docker image and runs the whole suite against it; uploads `playwright-report/` and `test-results/` as artifacts on failure
    - the ruleset's required checks grow from `check` to `check`, `test`, `build`, `e2e`
  - `sonar-project.properties`: sources `apps/api/src`, `apps/web/src`, `packages/shared/src`, `tools/src` and `scripts`; tests are the `*.test.ts`, `*.spec.ts` and `*.stories.ts` files, which are excluded from the sources; `sonar.javascript.lcov.reportPaths` lists the root and the web coverage report. Its header comment names the job `test`.
  - `deploy.yml`:
    - runs after `ci` succeeds on `main` (`workflow_run`, checkout of `github.event.workflow_run.head_sha`), `permissions: contents: read`, `concurrency: deploy` without cancelling
    - job env: `APP_VERSION` = the first 7 characters of the deployed commit
    - steps: setup as in `ci.yml`; from the repository root (the CLI applies the project's Root Directory `apps/api`) with `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` from `vars`: `pnpm exec vercel pull --yes --environment=production --token=$VERCEL_TOKEN`, then `pnpm exec vercel build --prod --token=$VERCEL_TOKEN` (the one build of the job; it also leaves `apps/api/dist`); only then `pnpm --filter @wegweiser/api run db:migrate` with `DATABASE_URL: ${{ secrets.DATABASE_URL_UNPOOLED }}`, so a failing build leaves the database untouched; then `pnpm exec vercel deploy --prebuilt --prod --token=$VERCEL_TOKEN`
    - migrations stay backward compatible with the running version (add first, remove in a later release), because they run before the new version goes live
    - finally the end-to-end smoke tests against the deployed app: `pnpm --filter @wegweiser/e2e exec playwright install --with-deps chromium && BASE_URL=${{ vars.APP_URL }} EXPECTED_VERSION=$APP_VERSION pnpm --filter @wegweiser/e2e run test:e2e --grep @smoke`. A failure marks the deploy red; `vercel rollback` restores the previous production deployment.
  - `storybook.yml`:
    - runs after `ci` succeeds on `main`, `permissions: contents: read`
    - guard before deploying: `curl -s -o /dev/null -w '%{http_code}' ${{ vars.STORYBOOK_URL }}` must be `401`, or `302` with an https redirect to `vercel.com` or `*.vercel.com` (a 302 elsewhere or without a location fails). Behind Vercel Authentication an anonymous browser-like request is redirected to `vercel.com/sso-api` (302) and a JSON request gets 401 (observed on 2026-12-12, not documented by Vercel); any other answer, `200` above all, means the protection is off or the URL is wrong, and the job fails without deploying.
    - builds Storybook (`pnpm --filter @wegweiser/web run build-storybook`), then deploys the static folder with `pnpm exec vercel deploy apps/web/storybook-static --prod --yes --token=$VERCEL_TOKEN`, with `VERCEL_PROJECT_ID` set to `vars.VERCEL_STORYBOOK_PROJECT_ID`
    - runs the same guard again after the deploy
  - The Docker image is built and tested in the `e2e` job, but not published; publishing it to a registry waits until the project actually moves to an EU host.
  - Renovate (plan 0) keeps dependencies, action pins and the image digests current; there is no Dependabot version-update config.

- [ ] **Step 1: Write the failing test** `vercel-config.test.ts`, reading `apps/api/vercel.json`:
  - "runs functions in Frankfurt only": `regions` equals `['fra1']`.
  - "sends deep links to the SPA but never api paths": the rewrite's `source` as a regex (`new RegExp('^' + source + '$')`) matches `/einstellungen`, `/` and `/apix`, and does not match `/api`, `/api/health` or `/api/nope`.
  - "sets the security headers": the headers for `/(.*)` contain the three keys and values above.
  - "does not deploy from git": `git.deploymentEnabled` is `false`.
- [ ] **Step 2: Extend `scripts/workflows.test.ts`:**
  - `ci.yml` has the jobs `check`, `test`, `build` and `e2e`, and no `sonar` job. The plan 0 test "ci.yml sonar job" changes to the scan step in `test`, with the same condition.
  - `deploy.yml` and `storybook.yml` contain `workflow_run`, `github.repository_owner == 'mheob'`, no `pull_request_target`, and pinned actions; the existing checks for pinned actions and read-only permissions cover them too.
  - `storybook.yml` runs the guard both before and after `vercel deploy`.
- [ ] **Step 3: Run the tests.** Expected: FAIL.
- [ ] **Step 4: Write `vercel.json`, the `vercel-build` script and the workflows.** Check the workflows with `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12` (the upstream tool, as in plan 0; the npm package `actionlint` is an outdated wrapper). No output means pass. Run the tests again. Expected: PASS.
- [ ] **Step 5: Run the full suite locally.** Extend the `ci` script and run `pnpm run ci`. Expected: PASS end to end. Also run `pnpm --filter @wegweiser/api run vercel-build` once and check that `apps/api/public/index.html` exists.
- [ ] **Step 6: Check the Vercel delivery on a preview before merging.** The NestJS preset adds its own catch-all route to the function, and Vercel does not document how it orders against `vercel.json` rewrites. From the branch, with Alex's projects in place, run `vercel pull`, `vercel build` and `vercel deploy --prebuilt` without `--prod`. Alex opens the preview URL in his signed-in browser (previews are protected) and checks: `/einstellungen` shows the app after a reload, `/api/health` shows `ok`, `/api/nope` shows `{"error":"not_found"}`, and the response headers of `/` contain `x-content-type-options: nosniff`. If deep links return the JSON 404 instead of the app, **stop and ask Alex**: the fallback is a second Vercel project for the web app that rewrites `/api/:path*` to the API project, which changes the setup in #41. If the function fails to start because Vercel loads `src/main.ts` with `require()`, bootstrap the API without top-level `await` and narrow the lint override `apps/*/src/main.ts` to `apps/web/src/main.ts` (decision record, open points).
  > **Note (2026-12-16, owner's decision):** The preview showed that the NestJS preset cannot run this app: Vercel compiled `src/main.ts` alone, without `dist/`, so the `#/*` imports failed at run time, and the web build never reached the CDN. The preset was replaced by our own Build Output (Task 10c): `apps/api/src/vercel.ts` is the function's entry, `pnpm --filter @wegweiser/api run build:vercel` writes `.vercel/output/`, and the workflow deploys it with `vercel deploy --prebuilt`, without `vercel pull` and `vercel build`.
- [ ] **Step 7: Put the Storybook behind protection before any real content goes out.**
  - Write a placeholder folder with an `index.html` containing only `Storybook folgt.`, and deploy it once by hand to `wegweiser-storybook` (`vercel deploy <folder> --prod`).
  - Alex turns on Vercel Authentication for all deployments of this project (#42).
  - Run the guard `curl` from `storybook.yml`. Expected: `401`, or `302` redirecting to `vercel.com`.
- [ ] **Step 8: Add the font licenses.** Take the OFL texts from the upstream font projects (EB Garamond: `github.com/octaviopardo/EBGaramond12`, Lato: `latofonts.com`). Verify that both files contain "SIL OPEN FONT LICENSE".
- [ ] **Step 9: Extend `README.md` (English, created in plan 0).**
  - Purpose in two lines and a pointer to the spec.
  - Setup: Node 26, pnpm, Docker, `pnpm install`, `pnpm run gen`, `cp .env.example .env`, `docker compose up db`, then `pnpm --filter @wegweiser/api dev` and `pnpm --filter @wegweiser/web start`; `node tools/src/sync-design.ts` only when the design system changes.
  - The command table and the CI section from plan 0 updated: the new scripts, the jobs `check`, `test`, `build` and `e2e`, and what `pnpm run ci` runs.
  - Scripts and the four test layers, saying which test type belongs to which change:
    - an API route gets a Vitest test with the Nest testing module (PGlite)
    - a component gets a story with a `play` function, checked by axe in light and dark
    - a user flow gets a Playwright test, run against the Docker image
  - The manifest hex exception.
  - The two delivery paths: Vercel (deploy workflow, migrations, smoke tests, rollback) and the Docker image (`docker compose up --build`, environment variables).
  - The Storybook behind Vercel Authentication (who grants access and where).
  - The public-repository rules from the Global Constraints (no secrets, invented example data only).
  - In the same pull request, as `docs/agents/tooling.md` requires: `.github/CONTRIBUTING.md` gets the new commands; `docs/agents/tooling.md` gets the framework rules and the pins from the Global Constraints; `docs/agents/testing.md` gets the commands of the four test layers.
- [ ] **Step 10: Commit, push the branch and open the pull request.**
  - Commit `ci: add test, build, e2e, deploy and storybook`.
  - Push `feat/9-stage-1a-skeleton` and open the pull request with `Closes #9` in its body (Kodiak squashes with the title and body).
  - Expected: all CI jobs are green on the pull request. Add `test`, `build` and `e2e` as required checks in the ruleset (Claude updates it after Alex's OK).
  - After merging, `deploy` (including the `@smoke` end-to-end tests against `APP_URL`) and `storybook` run on `main` and are green.
- [ ] **Step 11: Check the published results by hand.**
  - The app opens in a browser in light and dark, and `/api/health` reports the commit as version.
  - The Storybook URL first asks for a Vercel sign-in, then shows the stories. Icons and logos load.

## Out of scope for 1a

- Sign-in, roles and rights, CSP, custom domain: 1b. Until then the production URL shows only the empty shell, and the Vercel production project holds the invented example values for the three `WEG_*` variables (`/api/identity` and the footer are public without sign-in). The real values go in together with the sign-in (decision R14).
- Audit log, notifications, Vercel Cron Jobs and the Docker scheduler, mail provider: 1c.
- Sentry (error tracking): decided later (#45); not part of the foundation or 1a.
- Comments and attachments with Vercel Blob (behind the app's own storage interface) and retention periods: stage 2.
- Publishing the Docker image to a registry: when the project moves to an EU host.
- Service worker and push notifications: later extension.
