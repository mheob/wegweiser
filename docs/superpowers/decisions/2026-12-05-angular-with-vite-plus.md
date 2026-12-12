# Decision: Angular CLI and NestJS next to Vite+

- **Status:** accepted
- **Spike run:** 2026-12-12, plan 0 Task 3, in a throwaway repository seeded from the plan branch at `d097e19` (Tasks 1–2). Nothing from the spike is merged except this record.
- **Applies to:** plan 1a (`2026-12-02-stage-1a-skeleton-and-testing.md`), which copies the lines in "Lines for plan 1a".

## Decision

Vite+ for the repository, Angular CLI for the app. Vite+ (`vp check`, `vp staged`, `vp test`) stays the repository toolchain; the Angular CLI builds, serves and unit-tests `apps/web`; the Nest CLI builds `apps/api`, whose tests run under `vp test`. All seven pass criteria hold on Node 26 with the `vite@*`/`vitest@*` overrides, four of them with a recorded workaround: TypeScript 6.0 instead of 7.0 (Angular, the Nest CLI's schematics and typescript-eslint need it), an `angular-html` association for oxfmt, ESLint for the `.html` templates (oxlint cannot parse them), and `consistent-type-imports` switched off for `apps/api/src` (its autofix breaks Nest's dependency injection). Vitest 5 (`5.1.2`, the version vite-plus bundles) is the one Vitest for the whole workspace. Decorator metadata for the API tests comes from Vite+'s built-in Oxc transform; `unplugin-swc` is not needed. The fallback "no Vite+" is not taken, so Tasks 2 and 4 need no change for it.

## Context

- Plan 0 sets up Vite+ (oxlint, oxfmt, tsrs type check, staged hook, bundled Vitest) before any app exists. Alex chose Angular (SPA, standalone, zoneless, signals) and NestJS 12 (ESM) on 2026-12-12.
- The open questions were: does the Angular CLI work with Vite+'s Vite and Vitest (overrides), can oxfmt and oxlint handle Angular sources and templates, which TypeScript version, which compiler emits decorator metadata for Nest under Vitest, and does `vp staged` cover `.html`.
- R14 (Alex, 2026-12-12): `oxlint` and `oxfmt` are not direct dependencies; vite-plus provides them and pnpm's auto-installed peers of `@mheob/oxlint-config` and `@mheob/oxfmt-config` resolve to the same instances. The spike was re-checked after removing both from the root (`vp check`, `vp test`, `ng generate` unchanged).

## Versions used

All newest stable on 2026-12-12 and at least one day old (`minimumReleaseAge: 1440`), except where noted.

| Package | Version | Note |
|---|---|---|
| Node | 26.15.0 | major from root `package.json` `engines.node: "^26.0.0"` (Alex decided on 2026-12-12 to keep few root config files) |
| pnpm | 12.29.0 | |
| vite-plus | 1.10.0 | bundles `@voidzero-dev/vite-plus-core` 8.4.2000 (Vite 8.4.2, Rolldown 1.4.0), vitest 5.1.2, oxlint 1.97.0, oxfmt 0.82.0, tsrs 7.1.0-rc.1 |
| @angular/core, common, compiler, compiler-cli, forms, platform-browser, router | 22.3.3 | |
| @angular/build, @angular/cli | 22.3.1 | |
| @nestjs/common, core, platform-express, testing | 12.6.3 | |
| @nestjs/cli | 12.0.15 | |
| @nestjs/schematics | 12.0.17 | |
| typescript | 6.0.3 | not 7.0.2 (newest), see criterion 1 notes |
| angular-eslint, @angular-eslint/eslint-plugin | 22.8.0 | |
| typescript-eslint | 8.75.0 | |
| eslint | 10.16.0 | 10.17.0 was published 2026-12-11 19:40 UTC, younger than one day |
| jsdom | 31.2.0 | |
| rxjs 7.8.2, tslib 2.9.1, reflect-metadata 0.2.2, @types/express 5.0.6, @types/node 26.6.12 | | |
| unplugin-swc 2.0.0, @swc/core 1.16.30 | | tested as fallback only, not adopted |

## Results per criterion

| # | Criterion | Result |
|---|---|---|
| 1 | `pnpm install` with catalog, strict builds, `minimumReleaseAge`, generated `apps/web` | pass, with workaround: TypeScript `~6.0.3`; four `allowBuilds: false` entries |
| 2 | Node 26 in Angular's range, `ng build` and `ng test` work | pass |
| 3 | `ng build` and `ng test --watch=false` pass with the `vite@*`/`vitest@*` overrides | pass (no override skipped) |
| 4 | `vp check` has no errors on Angular sources; oxfmt stable on a second run | pass, with workaround: oxfmt `associations` entry `angular-html` |
| 5 | Template linting catches a deliberate error | pass, with workaround: oxlint cannot read `.html`; ESLint with angular-eslint lints `*.html` only. The TypeScript-side angular-eslint rules run in oxlint through `jsPlugins` |
| 6 | `vp staged` formats a changed `.ts` and `.html` | pass |
| 7 | NestJS app builds with the Nest CLI, passes `vp check`, DI test under `vp test` | pass, with one lint override (see pitfalls: `consistent-type-imports`) |

### 1. Install

- `ng new` (Angular CLI 22.3.1) writes its dependencies with ranges and a nested `apps/web/pnpm-workspace.yaml`; Nest CLI 12.0.15 writes ranges too. All moved to the root catalog; `pnpm check:catalog` passes.
- TypeScript: the catalog had `typescript: ^7.0.2`. `@angular/compiler-cli` and `@angular/build` 22.3 declare `typescript: ">=6.0 <6.1"`, `@nestjs/schematics` `^6.0.0`, `@nestjs/cli` depends on `typescript: ~6.0.2`, and `typescript-eslint` 8.75.0 (required at runtime by `angular-eslint`) declares `>=4.8.4 <6.1.0`. With 7.0.2 installed, `pnpm peers check` reports the unmet peers and `ng build` fails:

  ```text
  ✘ [ERROR] Angular compilation initialization failed. [plugin angular-compiler]
    TypeError: Cannot read properties of undefined (reading 'Error')
        at readConfiguration (.../@angular+compiler-cli@22.3.3_..._typescript@7.0.2/.../chunk-SDRNTL2J.js:507:42)
  ```

  With `typescript: ~6.0.3` for the whole workspace (one version, `pnpm why typescript` → `Found 1 version of typescript`) everything below passes. `vp check` is not affected: it type-checks with its own tsrs (a Rust port of TypeScript 7, `tsrs@7.1.0-rc.1`), independent of the installed `typescript`. No part of the workspace needs TypeScript 7, so no named catalog.
- `strictDepBuilds`: the install fails with `ERR_PNPM_IGNORED_BUILDS: @parcel/watcher@2.6.0, esbuild@0.28.2, lmdb@3.5.9, msgpackr-extract@3.0.7` (all from `@angular/build`). The nested workspace file that `ng new` writes denies exactly these four (`false`), and with them denied in the root `allowBuilds` the install, `ng build`, `ng serve` and `ng test` work, because all four ship prebuilt binaries as optional dependencies. No build script is allowed (`true`) anywhere.
- Harmless install notes: `@emnapi/core`/`@emnapi/runtime` peer warnings (WASM fallbacks of `oxc-parser`/`rolldown` inside `@angular/build`, unused on native platforms) and `dts-resolver@3.0.0` deprecated (inside `@angular/build`).

### 2. Node 26

- `engines.node`: `@angular/core`, `@angular/cli`, `@angular/build` `^22.22.3 || ^24.15.0 || >=26.0.0`; `@nestjs/core` `>= 20`; `@nestjs/cli` `>= 20.11`; `vitest@5.1.2` `^22.12.0 || ^24.0.0 || >=26.0.0`; `vite-plus` `^22.18.0 || ^24.11.0 || >=26.0.0`. Node 26.15.0 is inside all of them.
- On Node 26.15.0: `ng build`, `ng serve`, `ng test`, `nest build`, `node dist/main.js`, `vp test` all ran without warnings about the runtime. Node stays at 26.

### 3. Angular CLI with the overrides

- With `overrides: { vite@*: "catalog:", vitest@*: "catalog:" }`, `@angular/build` (which pins `vite: 8.3.8`) resolves `vite` to `@voidzero-dev/vite-plus-core@8.4.2000` and `vitest` to `5.1.2`. `pnpm why vite` → `Found 1 version of @voidzero-dev/vite-plus-core`; `pnpm why vitest` → `Found 1 version of vitest`.
- `ng build`: `Application bundle generation complete. [1.159 seconds]` (`dist/web`, 219.55 kB initial).
- `ng test --watch=false`: `RUN v5.1.2 …/apps/web`, `Test Files 1 passed (1)`, `Tests 2 passed (2)` (jsdom 31.2.0).
- `ng serve` answers 200 for `/` and `/main.js`. It logs one deprecation from the newer Vite: `The css.devSourcemap option is deprecated. Please use dev.sourcemap.css instead.` (Angular passes the old option; no effect.)
- Without the overrides, `@angular/build` installs its own `vite@8.3.8` next to vite-plus-core (two Vites); the adapted `check:vite-plus` script fails on that (`@angular/build resolves vite to vite@8.3.8, but vite-plus vite-plus@1.10.0 declares @voidzero-dev/vite-plus-core@8.4.2000.`). With the overrides it passes.
- The Angular unit-test builder does not read `vite.config.ts` (`runnerConfig` defaults to `false`), so the root `test` block does not affect `ng test`.

### 4. `vp check` and oxfmt on Angular sources

- Type check: tsrs follows `apps/web/tsconfig.json`'s project references (`tsconfig.app.json`, `tsconfig.spec.json`) and `apps/api/tsconfig.json`. A deliberate `protected readonly wrong: number = this.label();` in a component with `input()`, `signal()` and `computed()` gives exactly `typescript(TS2322): Type 'string' is not assignable to type 'number'`; decorators and signals give no false errors. Proof that the app tsconfig is used: removing `experimentalDecorators`/`emitDecoratorMetadata` from `apps/api/tsconfig.json` turns the Nest decorators into `TS1206: Decorators are not valid here` and `TS1241`.
- `vp check` does not type-check templates. A template error (`{{ title().missing }}`) passes `vp check` and fails `ng build` with `TS2339: Property 'missing' does not exist on type 'string'`. CI must run `ng build` (plan 1a does).
- Lint: after trimming the generated sample code (type-only imports as `import type`, explicit accessibility, `vite-plus/test` imports, no `any` assertion) the result is `Found 0 errors and 6 warnings`. The warnings are style rules of `@mheob/oxlint-config`; warnings do not fail `vp check` (exit 0), but the repository gate expects 0 warnings. Two of them recur on every file of their kind that plan 1a writes, so the root config gets a targeted override for each (see "Root `vite.config.ts`"; verified in the spike, `Found 0 errors and 2 warnings` afterwards): `vitest/consistent-test-filename` on every Angular `*.spec.ts` (the preset expects `*.test.ts`, `ng generate` writes `*.spec.ts`), and `node/no-top-level-await` in both `main.ts` entry files. The other two (`node/no-process-env`, `no-magic-numbers` for the port) come from the generated sample `main.ts` only; plan 1a's `readConfig` replaces that code and decides them there.
- Formatting: oxfmt formats `*.html` as plain HTML by default and then treats Angular control flow as text: `@let total = …; @switch (mode()) { @case ('a') { <span>A {{ total }}</span> } @default` ends up on one wrapped line, and the `@for (item of [ … ]; track …)` block of the generated `app.html` is re-wrapped like prose. oxfmt 0.82 has `associations` with the language `angular-html` (the counterpart of the `parser: angular` override that `ng new` writes into its `.prettierrc`). With it, `@for`, `@switch`, `@let`, `@defer`, bindings and the embedded `<style>` format correctly, and a second `vp fmt` run changes nothing (`diff` of run 1 and run 2 is empty; `vp fmt --check` → `All matched files use the correct format.`). The rest of `@mheob/oxfmt-config` (single quotes, tabs, print width 100) matches the Angular CLI's own Prettier settings except tabs, so no other option is needed.

### 5. Template linting

- oxlint first: `jsPlugins` with `@angular-eslint/eslint-plugin-template` loads, but oxlint parses only JS/TS. `vp lint apps/web/src/app/app.html` prints `No files found to lint. Please check your paths and ignore patterns.`, and the deliberate `@if (title() == 'web')` passes `vp check`. oxlint has no custom-parser support, so templates cannot be linted there.
- Fallback that works: ESLint 10.16.0 with `angular-eslint` 22.8.0 (`templateRecommended` + `templateAccessibility`), config `apps/web/eslint.config.js`, files `src/**/*.html` only. The same deliberate error:

  ```text
  apps/web/src/app/app.html
    229:9  error  Expected `===` but received `==`  @angular-eslint/template/eqeqeq
  ✖ 1 problem (1 error, 0 warnings)
  ```

  After the fix: exit 0. `eslint.config.ts` needs `jiti` or `--flag unstable_native_nodejs_ts_config` in ESLint 10 (the flag works on Node 26); `eslint.config.js` needs neither, so the config is plain ESM JavaScript (`apps/web` has `"type": "module"`).
- TypeScript-side Angular rules in oxlint: `jsPlugins: [{ name: 'angular', specifier: '@angular-eslint/eslint-plugin' }]` works. A probe component with `standalone: false` and `@Input('alias')` reports `angular(prefer-standalone)`, `angular(prefer-signals)` and `angular(no-input-rename)` as errors. Rules that need type information crash in oxlint's JS plugin host (`Error running JS plugin … You have used a rule which requires type information`, seen with `no-uncalled-signals`); they are `no-uncalled-signals`, `prefer-signal-model`, `reactive-context-must-read-signal`, `no-developer-preview` and `no-experimental` (all call `getParserServices`). `prefer-signals` uses type information only with `useTypeChecking: true` (default `false`) and works. So oxlint runs the `ts-recommended` set plus `prefer-signals`; the five type-aware rules stay off.
- Inline templates (`template:` in a `.ts` file) are not linted by this setup (that would need angular-eslint's processor and the typescript-eslint parser in ESLint). Components use `templateUrl` files.

### 6. `vp staged`

- A `.ts` file rewritten with double quotes, 4-space indentation and one long decorator line, and an `.html` change `@if (title() === 'web') {   <p   class="note"   >Beispiel</p>\n      }`, both staged, then `vp staged`:

  ```text
  ✔ pnpm --filter @wegweiser/web exec eslint
  ✔ vp check --fix
  ```

  Afterwards the `.ts` file is identical to the formatted original and the `.html` reads `@if (title() === 'web') {\n\t\t\t\t<p class="note">Beispiel</p>\n\t\t\t}`; the fixes are in the index.
- The same with `==` in the template fails the hook: `✖ pnpm --filter @wegweiser/web exec eslint … 229:9 error Expected === but received == … ✖ Failed to run tasks for staged files!` and the original state is restored.

### 7. NestJS in `apps/api`

- Generated with `pnpm dlx @nestjs/cli@12.0.15 new api --directory apps/api --package-manager pnpm --skip-git --skip-install --strict`. Nest CLI 12 already writes an ESM app (`"type": "module"`, `module`/`moduleResolution` `nodenext`, `.js` in relative imports, top-level `await bootstrap()`), a Vitest 4.1 setup, an oxlint config, Prettier, `AGENTS.md`/`CLAUDE.md`, and it wires `@nestjs/observe` (a hosted telemetry service, with placeholder keys) into `AppModule` and `main.ts`. All of that except the ESM app is removed (see "Lines for plan 1a").
- Build: Nest CLI with its default compiler (`tsc`, TypeScript 6.0.3): `nest build` exit 0, `dist/main.js` contains `__metadata("design:paramtypes", [GreetingRepository])`; `PORT=3317 node dist/main.js` answers `GET /` → `Hallo Beirat [200]` and `GET /Beispiel` → `Hallo Beirat Beispiel [200]`.
- `vp check`: 0 errors for the module, controller (with `@Get(':name')` and the parameter decorator `@Param('name')`), service and repository.
- DI test under `vp test` (`apps/api/test/app-module.test.ts`): `Test.createTestingModule({ imports: [AppModule] })` resolves `AppController` → `AppService` → `GreetingRepository` through constructor injection, plus a probe that `Reflect.getMetadata('design:paramtypes', AppService)` equals `[GreetingRepository]`:

  ```text
  ✓ |@wegweiser/api| test/metadata-probe.test.ts > decorator metadata > records the constructor parameter types
  ✓ |@wegweiser/api| test/app-module.test.ts > app module > injects the service and its repository through the constructor
  ```

- Decorator metadata compiler: Vite+'s built-in Oxc transform reads `experimentalDecorators` and `emitDecoratorMetadata` from the nearest `tsconfig.json` and emits `design:paramtypes` (`@oxc-project/runtime` `decorateMetadata` helper). Without `emitDecoratorMetadata` (and a cleared cache) both tests fail: `TypeError: Cannot read properties of undefined (reading 'getHello')`, `expected undefined to strictly equal [ [Function GreetingRepository] ]`. So no extra compiler is needed.
- `unplugin-swc` 2.0.0 with `@swc/core` 1.16.30 was tested as a fallback: `plugins: [swc.vite({ module: { type: 'es6' } })]` with `oxc: false` passes the same two tests under Vitest 5.1.2. It costs two dependencies and an `allowBuilds` entry (`@swc/core` has a `postinstall`; `false` is enough because the binary comes as an optional dependency). Not adopted.

## Answers for plan 1a

- **Vitest version:** Vitest 5 (`5.1.2`) for the whole workspace. Vite+ bundles it, `@angular/build` accepts `^4.0.8 || ^5.0.0`, `@storybook/addon-vitest` 11.0.5 accepts `^4 || ^5` (plus `@vitest/browser`, `@vitest/browser-playwright` `^4 || ^5`), and decorator metadata needs no `unplugin-swc`. The Storybook part rests on these peer ranges only: `@storybook/*` 11.0.5 was younger than `minimumReleaseAge` and Storybook was not installed or run in the spike. With the overrides, `pnpm why vitest` shows `Found 1 version of vitest`.
- **Decorator metadata:** Vite+'s built-in Oxc transform with `"experimentalDecorators": true` and `"emitDecoratorMetadata": true` in `apps/api/tsconfig.json`. Plan 1a drops `unplugin-swc` and the "NestJS SWC recipe".
- **Nest compiler:** the Nest CLI's default `tsc` builder (TypeScript 6.0.3); `nest-cli.json` as generated.
- **Module format of the API:** ESM, as Nest CLI 12 generates it: `"type": "module"`, `module` and `moduleResolution` `nodenext`, relative imports end in `.js`.
- **angular-eslint route:** templates through plain ESLint (`apps/web/eslint.config.js`, `*.html` only); TypeScript-side Angular rules through oxlint `jsPlugins` in the root config.
- **`vp test run` vs `vitest run`:** `vp test run` in `apps/api` and in plain Vitest packages (`packages/shared`), with `vite-plus` as their dev dependency. Test files import from `vite-plus/test`, not `vitest`: the root rule `vite-plus/prefer-vite-plus-imports` is an error (it flagged the generated `import { defineConfig } from 'vitest/config'`). Angular specs import from `vite-plus/test` as well; `ng test` runs them unchanged (Vitest's globals types are then not needed). `apps/web` keeps `test: ng test --watch=false`.
- **Overrides:** both `vite@*` and `vitest@*` apply; none is skipped.
- **`check:vite-plus`:** yes, plan 1a adds vereinsbote's `scripts/check-vite-plus-versions.ts` with the overrides, adapted to this workspace (expectations below). It caught the two-Vite state in the spike.
- **One Vitest version:** yes, see above; also one `typescript` and one vite-plus-core.

## Lines for plan 1a

Versions are those of 2026-12-12. When plan 1a runs, it takes the newest stable versions then, except the deliberate pins: `typescript` stays on 6.0.x until Angular, the Nest CLI and typescript-eslint accept 7; `vite`, `vitest` (and `@vitest/*` packages) follow what vite-plus declares (`vp toolchain`).

### `pnpm-workspace.yaml`

Catalog entries to add or change (merge into the existing sorted catalog; no `oxlint`/`oxfmt` entries, R14):

```yaml
catalog:
  "@angular-eslint/eslint-plugin": ^22.8.0
  "@angular/build": ^22.3.1
  "@angular/cli": ^22.3.1
  "@angular/common": ^22.3.3
  "@angular/compiler": ^22.3.3
  "@angular/compiler-cli": ^22.3.3
  "@angular/core": ^22.3.3
  "@angular/forms": ^22.3.3
  "@angular/platform-browser": ^22.3.3
  "@angular/router": ^22.3.3
  "@nestjs/cli": ^12.0.15
  "@nestjs/common": ^12.6.3
  "@nestjs/core": ^12.6.3
  "@nestjs/platform-express": ^12.6.3
  "@nestjs/schematics": ^12.0.17
  "@nestjs/testing": ^12.6.3
  "@types/express": ^5.0.6
  # Pinned to `vitest` below: the coverage provider must be the Vitest it measures for.
  "@vitest/coverage-v8": 5.1.2
  angular-eslint: ^22.8.0
  eslint: ^10.16.0
  jsdom: ^31.2.0
  reflect-metadata: ^0.2.2
  rxjs: ^7.8.2
  tslib: ^2.9.1
  # Only `angular-eslint` imports it (ESLint for the templates).
  typescript-eslint: ^8.75.0
  # Angular 22 (`@angular/compiler-cli`, `@angular/build`: peer `>=6.0 <6.1`), `@nestjs/schematics`
  # (peer `^6.0.0`) and typescript-eslint (peer `<6.1.0`) need TypeScript 6.0; with 7.0 `ng build` fails.
  # The Nest CLI also depends on its own `typescript: ~6.0.2`, so a 7.x here would install a second
  # TypeScript and break "one version". `vp check` type-checks with its own tsrs (TypeScript 7) regardless.
  typescript: ~6.0.3
  # vite-plus pins vite, vitest and its tools; the overrides below force these versions on every
  # package, and `pnpm check:vite-plus` checks that they still match vite-plus.
  vite: npm:@voidzero-dev/vite-plus-core@8.4.2000
  vite-plus: 1.10.0
  # Pinned to the Vitest that vite-plus bundles (`vp toolchain`).
  vitest: 5.1.2

overrides:
  vite@*: "catalog:"
  vitest@*: "catalog:"
```

`vite-plus` changes from `^1.10.0` to the exact `1.10.0` (as in vereinsbote), so a lockfile refresh cannot move it away from the `vite` and `vitest` pins it declares. The spike ran with `^1.10.0` (resolved to 1.10.0); the exact pin itself is untested.

`@vitest/coverage-v8` was added in a second spike pass: as a root dev dependency only, `vp test run --coverage` (root: `Coverage enabled with v8`, `Tests 8 passed (8)`) and `ng test --watch=false --coverage` in `apps/web` (`Coverage enabled with v8`, `Tests 2 passed (2)`) both ran, so `apps/web` needs no own entry.

`allowBuilds` (replaces `allowBuilds: {}`):

```yaml
allowBuilds:
  # `@angular/build` brings these; each ships prebuilt binaries as optional dependencies, so its
  # install script only re-checks or rebuilds them. `ng new` denies the same four.
  "@parcel/watcher": false
  esbuild: false
  lmdb: false
  msgpackr-extract: false
```

### Root `package.json`

- `devDependencies` add: `"@angular-eslint/eslint-plugin": "catalog:"` (loaded by oxlint's `jsPlugins` from the root config; its peers `eslint`, `@typescript-eslint/utils` and `typescript` are auto-installed) and `"@vitest/coverage-v8": "catalog:"` (coverage for `vp test` and `ng test`).
- `scripts` add: `"check:vite-plus": "node scripts/check-vite-plus-versions.ts"`.
- The root `test` script (`vp test`) does not run the Angular tests (see `test.projects` below). CI and the `ci` script must also run `pnpm --filter @wegweiser/web test`, `pnpm --filter @wegweiser/web run lint:templates` and `pnpm --filter @wegweiser/web run build` (template type errors only show there).

### `scripts/check-vite-plus-versions.ts`

The complete file as it ran in the spike (adapted from vereinsbote's `scripts/check-vite-plus-versions.ts`). Differences from vereinsbote's file:

- `expectations`: the `apps/web` → `vite` entry is replaced by `@angular/build` → `vite`, `@angular/build` → `vitest` and `apps/web` → `vitest` (new `angularBuild` constant); the root → `@vitest/coverage-v8` entry stays.
- Lint fixes: with only the `expectations` changed, `vp check` reports 9 warnings for this file under the repository's lint config (6 × `jsdoc/require-hyphen-before-param-description`, 3 × `typescript/no-unnecessary-condition`). So the `@param` descriptions get the hyphen (`@param path - …`), `declaredDependency` parses the `npm:` alias with `startsWith`/`lastIndexOf` instead of a regular expression with optional groups, and the comparison moves into `findMismatch` (one resolve per expectation, no `installed[index]` access). With these changes the file has no warning.
- Header comment and hint text are vereinsbote's, unchanged (`vp toolchain vite-plus-core` and `vp toolchain vitest` both work in vite-plus 1.10.0).

Results: `pnpm check:vite-plus` → `vite-plus 1.10.0: vite @voidzero-dev/vite-plus-core@8.4.2000 and vitest vitest@5.1.2 are installed as declared.`; without the overrides → `@angular/build resolves vite to vite@8.3.8, but vite-plus vite-plus@1.10.0 declares @voidzero-dev/vite-plus-core@8.4.2000.`, exit 1.

```ts
// Checks that the installed toolchain is the one `vite-plus` was released with. `vite-plus` pins
// `vite` (an `npm:` alias of its core package) and `vitest` to exact versions in its
// package.json; `@vitest/coverage-v8` must match `vitest`. The `vite@*` and `vitest@*` overrides in pnpm-workspace.yaml force the catalog's
// versions onto those pins, so a catalog entry that drifts from them installs without an error.
// This script compares what is installed with what `vite-plus` declares and exits with code 1 on
// a mismatch. Run it after `pnpm install`: `pnpm check:vite-plus`.

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

type JsonObject = Readonly<Record<string, unknown>>;

interface PackageId {
	readonly name: string;
	readonly version: string;
}

/** A package that must be installed at the version `vite-plus` declares for it. */
interface Expectation {
	/** Who resolves the package, for the report. */
	readonly from: string;
	/** The `package.json` it is resolved from. */
	readonly fromManifest: string;
	/** The name it is imported by. */
	readonly specifier: string;
	readonly expected: PackageId;
}

const rootUrl = new URL('../', import.meta.url);

function isJsonObject(value: unknown): value is JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads a package.json.
 *
 * @param path - The absolute path of the file.
 * @returns The parsed file.
 */
async function readManifest(path: string): Promise<JsonObject> {
	const json: unknown = JSON.parse(await readFile(path, 'utf8'));
	if (!isJsonObject(json)) throw new TypeError(`${path} is not a JSON object.`);
	return json;
}

/**
 * Resolves a package the way `import` does from the given package and reads its name and version.
 *
 * @param fromManifest - The package.json of the importing package.
 * @param specifier - The name the package is imported by.
 * @returns The path of the resolved package.json and the package's name and version.
 */
async function resolveInstalled(
	fromManifest: string,
	specifier: string,
): Promise<{ path: string; id: PackageId }> {
	const path = createRequire(fromManifest).resolve(`${specifier}/package.json`);
	const { name, version } = await readManifest(path);
	if (typeof name !== 'string' || typeof version !== 'string') {
		throw new TypeError(`${path} has no name and version.`);
	}
	return { id: { name, version }, path };
}

/**
 * What `vite-plus` declares for one of its dependencies: an exact version, or for `vite` an alias
 * `npm:<name>@<version>`.
 *
 * @param vitePlus - The package.json of `vite-plus`.
 * @param dependency - The dependency's name.
 * @returns The package name and version it must be installed as.
 */
function declaredDependency(vitePlus: JsonObject, dependency: string): PackageId {
	const { dependencies } = vitePlus;
	const spec = isJsonObject(dependencies) ? dependencies[dependency] : undefined;
	if (typeof spec !== 'string') {
		throw new TypeError(`vite-plus declares no dependencies.${dependency} to check against.`);
	}
	if (!spec.startsWith('npm:')) return { name: dependency, version: spec };
	const alias = spec.slice('npm:'.length);
	const versionAt = alias.lastIndexOf('@');
	return { name: alias.slice(0, versionAt), version: alias.slice(versionAt + 1) };
}

/**
 * Describes a package as `name@version`.
 *
 * @param id - The package.
 * @returns The description.
 */
function label(id: PackageId): string {
	return `${id.name}@${id.version}`;
}

const rootManifest = fileURLToPath(new URL('package.json', rootUrl));
const webManifest = fileURLToPath(new URL('apps/web/package.json', rootUrl));
const vitePlus = await resolveInstalled(rootManifest, 'vite-plus');
const vitePlusManifest = await readManifest(vitePlus.path);
const vite = declaredDependency(vitePlusManifest, 'vite');
const vitest = declaredDependency(vitePlusManifest, 'vitest');
// The Angular CLI's builder pins its own `vite` and takes `vitest` as a peer; it must get the same copies.
const angularBuild = await resolveInstalled(webManifest, '@angular/build');

const expectations: readonly Expectation[] = [
	{ expected: vite, from: 'vite-plus', fromManifest: vitePlus.path, specifier: 'vite' },
	{ expected: vitest, from: 'vite-plus', fromManifest: vitePlus.path, specifier: 'vitest' },
	// The coverage provider must be the Vitest it measures for (it is a root devDependency).
	{
		expected: { name: '@vitest/coverage-v8', version: vitest.version },
		from: 'the root',
		fromManifest: rootManifest,
		specifier: '@vitest/coverage-v8',
	},
	{ expected: vite, from: '@angular/build', fromManifest: angularBuild.path, specifier: 'vite' },
	{
		expected: vitest,
		from: '@angular/build',
		fromManifest: angularBuild.path,
		specifier: 'vitest',
	},
	{ expected: vitest, from: 'apps/web', fromManifest: webManifest, specifier: 'vitest' },
];

/**
 * Resolves one package and compares it with what `vite-plus` declares.
 *
 * @param expectation - The package, who resolves it and the version it must have.
 * @returns One line per mismatch (none or one).
 */
async function findMismatch(expectation: Expectation): Promise<string[]> {
	const { expected, from, fromManifest, specifier } = expectation;
	const { id: actual } = await resolveInstalled(fromManifest, specifier);
	return actual.name === expected.name && actual.version === expected.version
		? []
		: [
				`${from} resolves ${specifier} to ${label(actual)}, ` +
					`but vite-plus ${label(vitePlus.id)} declares ${label(expected)}.`,
			];
}

const results = await Promise.all(
	expectations.map(async (expectation) => findMismatch(expectation)),
);
const mismatches = results.flat();

if (mismatches.length > 0) {
	console.error(
		[
			...mismatches,
			'Set the catalog entries of vite and vitest in pnpm-workspace.yaml to these versions',
			'(`vp toolchain vite-plus-core`, `vp toolchain vitest`; @vitest/coverage-v8 takes the vitest version) and run `pnpm install`.',
		].join('\n'),
	);
	process.exitCode = 1;
} else {
	console.log(
		`vite-plus ${vitePlus.id.version}: vite ${label(vite)} and vitest ${label(vitest)} are installed as declared.`,
	);
}
```

### Root `vite.config.ts`

Additions to the existing config (everything else stays):

```ts
	fmt: {
		...fmtBaseConfig,
		// Component templates use Angular syntax (`@if`, `@for`, bindings); as plain HTML, oxfmt wraps
		// control-flow blocks like text. Same as the `parser: angular` override `ng new` writes for Prettier.
		associations: [{ files: ['apps/web/src/app/**/*.html'], language: 'angular-html' }],
		// ignorePatterns unchanged
	},
	lint: {
		// extends, ignorePatterns, options and rules unchanged
		jsPlugins: [
			{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' },
			{ name: 'angular', specifier: '@angular-eslint/eslint-plugin' },
		],
		overrides: [
			{
				// angular-eslint's TypeScript rules (ts-recommended plus `prefer-signals`) through oxlint's JS
				// plugins. Rules that need type information (`no-uncalled-signals`, `prefer-signal-model`,
				// `reactive-context-must-read-signal`, `no-developer-preview`, `no-experimental`) crash there.
				// Templates (`*.html`) are linted by ESLint in `apps/web`.
				files: ['apps/web/src/**/*.ts'],
				rules: {
					'angular/contextual-lifecycle': 'error',
					'angular/no-empty-lifecycle-method': 'error',
					'angular/no-input-rename': 'error',
					'angular/no-inputs-metadata-property': 'error',
					'angular/no-output-native': 'error',
					'angular/no-output-on-prefix': 'error',
					'angular/no-output-rename': 'error',
					'angular/no-outputs-metadata-property': 'error',
					'angular/prefer-inject': 'error',
					'angular/prefer-on-push-component-change-detection': 'error',
					'angular/prefer-signals': 'error',
					'angular/prefer-standalone': 'error',
					'angular/use-lifecycle-interface': 'warn',
					'angular/use-pipe-transform-interface': 'error',
				},
			},
			{
				// `ng generate` writes `*.spec.ts`, and the Angular unit-test builder runs them.
				files: ['apps/web/src/**/*.ts'],
				plugins: ['vitest'],
				rules: {
					'vitest/consistent-test-filename': ['warn', { pattern: String.raw`.*\.spec\.ts$` }],
				},
			},
			{
				// The entry files of both apps are ES modules that nothing `require()`s.
				files: ['apps/*/src/main.ts'],
				rules: { 'node/no-top-level-await': 'off' },
			},
			{
				// Nest resolves constructor dependencies from `design:paramtypes` (`emitDecoratorMetadata`). An
				// `import type` erases the class, and `vp check --fix` (staged hook) would break dependency
				// injection without a type error: oxlint's rule does not know about decorator metadata.
				files: ['apps/api/src/**/*.ts'],
				rules: {
					'typescript/consistent-type-imports': 'off',
					// Injected services are classes, not readonly data.
					'typescript/prefer-readonly-parameter-types': ['warn', { checkParameterProperties: false }],
				},
			},
		],
	},
	staged: {
		'*': 'vp check --fix',
		'**/package.json': 'pnpm check:catalog',
		'apps/web/src/**/*.html': 'pnpm --filter @wegweiser/web exec eslint',
	},
	test: {
		// `apps/web` is left out: the Angular CLI runs its tests (`ng test`), they need the Angular compiler.
		projects: [{ test: { include: ['scripts/**/*.test.ts'], name: 'scripts' } }, 'apps/api'],
	},
```

`test.projects` grows with `packages/*` and `tools` when they get tests (not tried in the spike). Without `projects`, root `vp test` also collects `apps/web/src/**/*.spec.ts` and fails on it (`FAIL apps/web/src/app/app.spec.ts`).

### `apps/web`

- Generate: `pnpm dlx @angular/cli@latest new web --directory apps/web --style css --routing --ssr false --skip-git --skip-install --package-manager pnpm --interactive=false --ai-config=none`.
- Delete: `apps/web/pnpm-workspace.yaml` (nested workspace; its `allowBuilds` moves to the root), `.prettierrc` (oxfmt with the association replaces it), `.editorconfig`, `.gitignore` (root files cover them), `.vscode/`, `README.md`. Remove `prettier` from the dev dependencies and the `packageManager` field.
- `package.json`:

  ```json
  {
  	"name": "@wegweiser/web",
  	"private": true,
  	"type": "module",
  	"scripts": {
  		"build": "ng build",
  		"lint:templates": "eslint",
  		"start": "ng serve",
  		"test": "ng test --watch=false"
  	},
  	"dependencies": {
  		"@angular/common": "catalog:",
  		"@angular/compiler": "catalog:",
  		"@angular/core": "catalog:",
  		"@angular/forms": "catalog:",
  		"@angular/platform-browser": "catalog:",
  		"@angular/router": "catalog:",
  		"rxjs": "catalog:",
  		"tslib": "catalog:"
  	},
  	"devDependencies": {
  		"@angular/build": "catalog:",
  		"@angular/cli": "catalog:",
  		"@angular/compiler-cli": "catalog:",
  		"angular-eslint": "catalog:",
  		"eslint": "catalog:",
  		"jsdom": "catalog:",
  		"typescript": "catalog:",
  		"typescript-eslint": "catalog:",
  		"vite-plus": "catalog:",
  		"vitest": "catalog:"
  	}
  }
  ```

  `vitest` stays a direct dev dependency: `@angular/build`'s unit-test builder resolves it as a peer. `"type": "module"` is needed for `eslint.config.js`.
- `angular.json`: unchanged from `ng new` (test target `"builder": "@angular/build:unit-test"` without options: runner Vitest, jsdom found automatically, includes `**/*.spec.ts` and `**/*.test.ts`, `runnerConfig: false`).
- `tsconfig.spec.json`: `"types": []` instead of `["vitest/globals"]`; specs import `describe`, `it`, `expect`, `beforeEach`, `assert` from `vite-plus/test`.
- `tsconfig.json`, `tsconfig.app.json`: unchanged (`experimentalDecorators: true`, `module: preserve`, `target: ES2022`, `isolatedModules: true`); tsrs accepts them.
- `eslint.config.js`:

  ```js
  // ESLint lints only the Angular templates; oxlint (`vp check`) covers every TypeScript file.
  import angular from 'angular-eslint';
  import { defineConfig } from 'eslint/config';

  export default defineConfig({
  	extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
  	files: ['src/**/*.html'],
  });
  ```

- Spec pattern that passes `vp check` (Angular's `ComponentFixture.nativeElement` is `any`; an `as HTMLElement` assertion is a `no-unsafe-type-assertion` error):

  ```ts
  const host: unknown = fixture.nativeElement;
  assert(host instanceof HTMLElement);
  expect(host.querySelector('h1')?.textContent).toContain('…');
  ```

- Use `inject()` instead of constructor injection in Angular code (the `angular/prefer-inject` rule enforces it), so `consistent-type-imports` stays on for `apps/web`.

### `apps/api`

- Generate: `pnpm dlx @nestjs/cli@latest new api --directory apps/api --package-manager pnpm --skip-git --skip-install --strict`.
- Delete: `.oxlintrc.json`, `.prettierrc`, `.gitattributes`, `AGENTS.md`, `CLAUDE.md`, `README.md`, `vitest.config.ts`, `vitest.config.e2e.ts`, the sample `src/app.controller.spec.ts` and `test/app.e2e-spec.ts`. Remove `@nestjs/observe` from `app.module.ts` and `main.ts` (`createObserveModule`, `ObserveModule.forRoot`, `instrument: ObserveInstrument`). Remove the dependencies `@nestjs/observe`, `@nestjs/mau`, `oxlint`, `oxlint-tsgolint`, `prettier`, `source-map-support`, `vite`, `vitest`, `@vitest/coverage-v8`, and the scripts `deploy`, `format`, `lint`, `start:debug`, `test:*`. Plan 1a re-adds `supertest` and `@types/supertest` itself.
- `package.json` (scripts besides `build` and `test` as plan 1a lists them):

  ```json
  {
  	"name": "@wegweiser/api",
  	"private": true,
  	"type": "module",
  	"scripts": {
  		"build": "nest build",
  		"start": "node dist/main.js",
  		"test": "vp test run"
  	},
  	"dependencies": {
  		"@nestjs/common": "catalog:",
  		"@nestjs/core": "catalog:",
  		"@nestjs/platform-express": "catalog:",
  		"reflect-metadata": "catalog:",
  		"rxjs": "catalog:"
  	},
  	"devDependencies": {
  		"@nestjs/cli": "catalog:",
  		"@nestjs/schematics": "catalog:",
  		"@nestjs/testing": "catalog:",
  		"@types/express": "catalog:",
  		"@types/node": "catalog:",
  		"typescript": "catalog:",
  		"vite-plus": "catalog:"
  	}
  }
  ```

- `tsconfig.json`: as generated, with `"types": ["node"]` instead of `["vitest/globals", "node"]`. The decisive lines: `"module": "nodenext"`, `"moduleResolution": "nodenext"`, `"experimentalDecorators": true`, `"emitDecoratorMetadata": true`, `"isolatedModules": true`, `"target": "ES2023"`, `"strict": true`. `tsconfig.build.json` as generated (`rootDir: ./src`, `include: ["src"]`). Extending the root `tsconfig.base.json` (which has `moduleResolution: bundler` and `noEmit`) was not tried; if plan 1a extends it, it must override those two for the Nest build.
- `nest-cli.json`: as generated (`"collection": "@nestjs/schematics"`, `"sourceRoot": "src"`, `"compilerOptions": { "deleteOutDir": true }`; builder `tsc` by default).
- `vite.config.ts` (replaces the generated `vitest.config.ts`; no SWC plugin):

  ```ts
  import { defineConfig } from 'vite-plus';

  export default defineConfig({
  	test: {
  		include: ['test/**/*.test.ts'],
  	},
  });
  ```

- Test imports: `import { describe, expect, it } from 'vite-plus/test';`. Plan 1a's code samples that import from `'vitest'` change to `'vite-plus/test'`.
- Root `.gitignore`: add `*.tsbuildinfo` (`incremental: true` in `apps/api/tsconfig.json` writes `tsconfig.build.tsbuildinfo` next to the config).

## Pitfalls found

- **`consistent-type-imports` breaks Nest DI on `--fix`.** The style category of `@mheob/oxlint-config` warns on `import { AppService } …` that is only used as a constructor parameter type, and `vp check --fix` (the staged hook) rewrites it to `import type`. oxlint 1.97 has no decorator-metadata exception (typescript-eslint has one). After the fix the metadata is `[Object]` and the DI test fails (`expected [ [Function Object] ] to strictly equal [ [Function GreetingRepository] ]`); `vp check` itself shows no error. Hence the `apps/api/src/**` override above.
- **Vitest 5 caches transforms on disk** (`fsModuleCache`, default on, `node_modules/.vitest-cache`), and the cache does not notice tsconfig changes. After changing decorator flags, tests kept passing on the old transform until `vp test --clearCache`. Run it after any compiler-option change in a tsconfig.
- **`ng generate` formats with oxfmt defaults.** The Angular CLI runs `oxfmt --write` on generated files (it finds the oxfmt that vite-plus installs), but standalone oxfmt reads `vite.config.ts` only when started through `vp`. New files therefore get double quotes and plain-HTML template formatting. Run `vp fmt` (or `vp check --fix`) after `ng generate`; the staged hook fixes it at the latest. This holds with and without `oxfmt` as a root dependency (checked after R14).
- **Template type errors appear only in `ng build`/`ng test`,** not in `vp check`.

## Consequences for plan 0

- **Tasks 2 and 4:** unchanged by the fallback question; the fallback without Vite+ is not needed (R14 changed Task 2's catalog separately). No root config change on the plan branch now (decided in the fix round: root config stays untouched until the apps exist): `associations`, `jsPlugins`, the overrides, `test.projects` and the staged `.html` entry arrive with the apps in plan 1a.
- **R14:** confirmed in the spike: with `oxlint` and `oxfmt` removed from the root `devDependencies` and the catalog, `pnpm install` resolves the peers of `@mheob/oxlint-config` and `@mheob/oxfmt-config` to vite-plus's `oxlint@1.97.0` and `oxfmt@0.82.0` (`pnpm why oxlint` → `Found 1 version of oxlint`), and `vp check` and `vp test` give the same results.
- **Task 5 (`.openidea/settings.toml`):** keep the two `vp` language servers (`vp lint --lsp`, `vp fmt --lsp`); no switch to plain oxlint/oxfmt servers. When the Angular app exists, add `"html"` and `"css"` to the languages of the oxfmt server so templates and styles format on save (not tried in an editor during the spike).
- **Task 8 (Renovate):** keep the group "vite-plus toolchain" (`vite-plus`, `@voidzero-dev/vite-plus-core`, `vitest`, `@vitest/coverage-v8`), because the overrides apply; plan 1a adds the `@vitest/coverage-v8: 5.1.2` catalog entry it covers. Add `@vitest/browser-playwright` to it when plan 1a adds Storybook's browser tests (vite-plus declares it as a peer at exactly `5.1.2`). The rule that disables solo `oxfmt` and `oxlint` updates is unnecessary (R14: they are no longer dependencies). Plan 1a adds an `allowedVersions: "<6.1"` rule for `typescript` together with the catalog change, so Renovate does not propose TypeScript 7.
- **Task 3 itself:** `check:vite-plus` stays out of plan 0 (a decision of the plan 0 review); plan 1a adds it.

## Changes to the plan 1a text

- Tech Stack: "decorator metadata … for example `unplugin-swc`" → Vite+'s built-in Oxc transform; Task 2 Step 1 drops "(decorator metadata through `unplugin-swc`, as in the NestJS SWC recipe)".
- Package scripts: `apps/api` and `packages/shared` `test` → `vp test run`; test files import from `vite-plus/test`.
- Task 2 Step 1 "Remove the generated sample controller, service and Jest setup": Nest CLI 12 generates a Vitest 4.1 setup, not Jest. The step removes `vitest.config.ts`, `vitest.config.e2e.ts`, the sample specs, the oxlint and Prettier files, `AGENTS.md`/`CLAUDE.md` and the `@nestjs/observe` wiring (list under "`apps/api`" above).
- Tech Stack "Storybook 10 with `@storybook/angular-vite`": the current major is 11 (`@storybook/angular-vite` 11.0.5 peers: `vite >=8.0.0`, `@angular/* >=21 <23`, `typescript ^5.9 || ^6 || ^7`, `@analogjs/vite-plugin-angular >=2.7.3`). With Vite+, its config would import `defineConfig` from `vite-plus` and the script would be `vp test run --config vitest.storybook.config.ts`; `@vitest/browser-playwright` must be `5.1.2` (vite-plus's peer). Not run in this spike.
- CI and the root `ci` script also run the web tests, the template lint and the web build (see root `package.json` above).

## Dead ends

- TypeScript 7.0.2 for the workspace: `ng build` fails (criterion 1).
- oxlint for templates: `.html` files are not read (criterion 5).
- Type-aware angular-eslint rules through oxlint `jsPlugins`: crash without parser services (criterion 5).
- `eslint.config.ts` without extra setup: ESLint 10 asks for `jiti`; avoided with `eslint.config.js`.

## Open points

- The four denied build scripts were checked on macOS arm64 only. CI (Linux) and the Docker image (plan 1a Task 8) must show that `ng build` works there too; if `lmdb` has no matching prebuilt binary on the image's libc, revisit `allowBuilds`.
- Storybook 11 with `@storybook/angular-vite` under Vite+ (above) is untested.
- The `@wegweiser/source` condition is untested in both apps. Plan 1a Task 1 puts `"customConditions": ["@wegweiser/source"]` into `tsconfig.base.json`, but neither generated app tsconfig extends it (`apps/web/tsconfig.json` uses `module: preserve`, `apps/api/tsconfig.json` `nodenext`, and the base has `moduleResolution: bundler` and `noEmit`). Plan 1a has to add `customConditions` to both app tsconfigs (or extend the base and override `module`, `moduleResolution` and `noEmit` for the Nest build), check that `ng build` resolves `@wegweiser/shared` through the condition, and give `apps/api/vite.config.ts` a `resolve.conditions` entry with `@wegweiser/source` (plus Vite's defaults) so `vp test` resolves the source too.
- `node/no-top-level-await` is off for `apps/api/src/main.ts` on the assumption that nothing `require()`s it. Plan 1a makes `main.ts` the Vercel entrypoint too (Task 2); if Vercel's NestJS preset loads it with `require(esm)`, top-level `await` fails there: then drop that file from the override and bootstrap without top-level `await`. Untested; the preview check in plan 1a Task 10 Step 6 shows it at the latest.
- Whether `vp fmt --lsp` in the editor applies the `angular-html` association was not tried.
- ESLint 10.17.0 and `@storybook/*` 11.0.5 were younger than `minimumReleaseAge` on 2026-12-12; plan 1a takes whatever is newest and mature when it runs.
