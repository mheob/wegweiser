# Tooling, commits and docs

Read this before you add or update a dependency, change a config file, a script, a Git hook or a workflow, or write a commit or a changeset.

## Toolchain

- Vite+ (`vp`) is the toolchain: `vp check` (format, lint, types), `vp test`, `vp staged`. Configure it only in `vite.config.ts`. Vite+ owns oxlint and oxfmt: do not add them as direct dependencies.
- pnpm comes from `packageManager`, Node from `engines.node` in `package.json` (there is no `.node-version`).
- `catalogMode: strict`: every dependency is `"catalog:"`, versions live only in `pnpm-workspace.yaml`. After touching dependencies run `pnpm check:catalog`.
- Always use the newest stable version of Node, pnpm and every dependency. An older one needs a reason as a comment at its catalog entry.
- Do not weaken `minimumReleaseAge`, `trustPolicy`, `strictDepBuilds` or `blockExoticSubdeps` in `pnpm-workspace.yaml`. GitHub Actions are pinned by commit SHA.
- Besides the workspace, TypeScript, Vite+ and editor files, the root holds only these tool configs: `commitlint.config.ts`, `sonar-project.properties`, `.cspell.json`, `.codebook.toml`. A tool config that can live in `.github/` or `.claude/` goes there.
- Prose is spell-checked (`pnpm cspell`). Add a legitimate word to `.cspell.json` or `.codebook.toml`, then run `pnpm cspell:sync`.
- `pnpm run gen` writes the generated, git-ignored files (`apps/api/src/version.ts`, the app icons). Run it after a fresh checkout before `vp check` and the tests.

## Pins

These versions stay behind "newest stable" on purpose (decision record `docs/superpowers/decisions/2026-12-05-angular-with-vite-plus.md`):

- `typescript` stays on `~6.0.x` until Angular, the Nest CLI and typescript-eslint accept 7. `vp check` type-checks with its own TypeScript 7 port regardless.
- `vite-plus` is pinned exactly. `vite`, `vitest` and every `@vitest/*` package take the versions Vite+ declares (`vp toolchain`); the overrides in `pnpm-workspace.yaml` force them, and `pnpm check:vite-plus` checks them.
- After every install, `pnpm why vitest` and `pnpm why typescript` each show exactly one version.
- `@noble/hashes` is a root devDependency that nothing imports. pnpm resolves the optional peer `@noble/hashes` of jsdom's `@exodus/bytes` from it, so every project gets one jsdom and one vite-plus. Without it, a vite-plus update installed vite-plus twice and the `tools` tests failed. `pnpm check:vite-plus` fails when a project gets a second copy.
- `strictDepBuilds` stays on. A package whose install script fails the install goes into `allowBuilds` as `false` only when it ships prebuilt binaries, with the reason as a comment. No build script is allowed (`true`) without Alex's OK.
- Docker base images are pinned by digest, with the tag in a comment.
- `croner` (the internal scheduler) runs the patterns of `apps/api/src/jobs/job-registry.ts`. A new job must fit `MAX_DAILY_WAKE_UPS` there: every run wakes the Neon database, and the free plan has a monthly limit. Reuse a time another job already has.

## Better Auth

- `better-auth`, `@better-auth/passkey` and `@better-auth/drizzle-adapter` are pinned exactly in the catalog, all to the same version. `better-auth` depends on its core and its adapters at its own exact version, and the passkey plugin must match them; a range, or one package ahead of the others, would install a second Better Auth.
- Renovate moves them in one pull request: the group `better-auth` in `.github/renovate.json` (`better-auth` and `@better-auth/*`). Update them by hand the same way: all three in one commit.
- The docs at better-auth.com are ahead of npm and describe options that the installed version does not have. Write code against the types of the installed version.
- Only `apps/api/src/db/` imports `@better-auth/drizzle-adapter`, as with Drizzle itself. Only `apps/api/src/storage/blob-storage.ts` imports `@vercel/blob`.

## Production install

- `pnpm deploy --prod` (the Vercel function, the Docker image) installs each production dependency with every optional peer that pnpm linked to it. pnpm links an optional peer whenever the workspace has it, so test and build tools can reach production: Better Auth's optional peers brought Vitest, Playwright, jsdom, Sass and drizzle-kit into the function, and Vercel refused it (336 MB, more than 15,000 files).
- An optional peer that production never loads gets an override `<package>><peer>: "-"` in `pnpm-workspace.yaml`, which removes the peer from that one package, with the reason in the comment there. Check the package's code first: the API must not import the peer on any path it uses. After `pnpm install`, the lockfile diff touches only that peer.
- The workspace tests cannot prove that production needs no removed peer: pnpm's hoisting still lets them find it. The proof is the e2e run against the Docker image (`pnpm deploy --prod`, like the function) and the smoke tests after each deploy.
- Accepted exception: `drizzle-orm` keeps its optional peer `@types/pg`, which brings `@types/node` and `undici-types` into the function (about 3 MB and 147 files that nothing loads). Removed, the types of `drizzle-orm/node-postgres` would rest on the hidden hoisting, and with `skipLibCheck` a broken hoist would silently turn the database layer's types into `any`.
- `build:vercel` checks the output (`checkLimits` in `apps/api/scripts/build-vercel-output.ts`) and prints its counts. It fails when it finds no package in the function's `node_modules/.pnpm` or misses one of `OUTPUT_LIMITS.runtimePackages` (`better-auth`), so a changed layout cannot blind it. It fails on a package of `OUTPUT_LIMITS.devOnlyPackages` in the function, on more than 15,000 files and symbolic links in the whole output (Vercel counts both), and on a function above 250 MB. Add a new test or build tool to that list. Every peer an override removes must be on it (a test checks this); dropping an override means removing its peer from the list too.

## Framework rules

- Angular code uses `inject()`, never constructor injection (`angular/prefer-inject`).
- Components keep their template in a `templateUrl` file: inline templates are not linted.
- After `ng generate`, run `vp fmt`; the CLI formats new files with oxfmt's defaults.
- Every test imports `describe`, `it`, `expect` and the rest from `vite-plus/test`, never from `vitest`; Angular specs too.
- An Angular spec reads `fixture.nativeElement` as `unknown` and narrows it with `assert(host instanceof HTMLElement)`, without a type assertion.
- Nest code imports injected classes as values, never with `import type`: decorator metadata needs the class. The lint rule that would rewrite the import is off for `apps/api/src`.
- After changing compiler options in a tsconfig, run `vp test --clearCache`. Vitest caches transforms and does not notice tsconfig changes.

## Workflows

- Every workflow declares `permissions: contents: read` at the top, checks out with `persist-credentials: false` (the release workflow is the documented exception) and never uses `pull_request_target`.
- The root script `ci` runs the commands of the CI jobs; change both together. `scripts/workflows.test.ts` checks that every command of the script is in `ci.yml`.
- Deploy workflows (`deploy.yml`, `storybook.yml`) run on `workflow_run` after CI, only for a successful push run on `main` in this repository (`github.repository_owner == 'mheob'`), and check out the commit CI tested. Their job `tip` lets a run deploy only while that commit is still the tip of `main`, so a late run of an older commit never replaces a newer one. `scripts/workflows.test.ts` checks this in both.
- Check workflow changes with `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12` (no output means pass).

## Deploy tools

- `deploy-tools/` holds the Vercel CLI (`vercel`, pinned exactly) as a pnpm project of its own: its own `package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml`. The root workspace does not include it, and its `pnpm-workspace.yaml` makes it the workspace root for every pnpm command inside it. The name says who uses it: the deploy workflows, nothing else.
- Only `deploy.yml` and `storybook.yml` install it (`pnpm --dir deploy-tools install --frozen-lockfile`). They run `deploy-tools/node_modules/.bin/vercel` from the repository root, where the CLI applies the project's Root Directory `apps/api`.
- The CLI only uploads; Vercel builds nothing. `deploy.yml` deploys our own Build Output (`.vercel/output/`), which `pnpm --filter @wegweiser/api run build:vercel` (`apps/api/scripts/build-vercel-output.ts`) writes after `pnpm run build`, with `vercel deploy --prebuilt`. `storybook.yml` deploys a static folder. No workflow runs `vercel pull` or `vercel build`; `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` name the project. `scripts/workflows.test.ts` checks this.
- Routes, the function's settings and the static files come from that script, the headers from `apps/api/src/security-headers.ts` (the app sets the same ones). `apps/api/vercel.json` keeps only `regions` and `git`: a prebuilt deploy ignores a build command, rewrites and headers there. The function's entry is `apps/api/src/vercel.ts`; `main.ts` stays the entry of the Docker image.
- `vercel curl` (and `vercel deploy --verify`) reach protected deployments only with the project's Protection Bypass for Automation. When the project has none and the current directory is linked to it (by `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`, or `.vercel/project.json`), the CLI creates one, and it stays on the project: a change to its Deployment Protection, which needs Alex's OK. Without the secret, the CLI only gets the redirect to the sign-in.
- Why: Vercel has published the CLI without provenance since 58.5.1, so `trustPolicy: no-downgrade` refuses it. Its exceptions stay in this deploy-only project, and the app's lockfile stays free of the CLI's packages (its `@vercel/cli-support` tree brings a second TypeScript, 5.9).
- Its `pnpm-workspace.yaml` mirrors the root's supply-chain settings (`strictDepBuilds`, `blockExoticSubdeps`, `trustPolicy`, `minimumReleaseAge`); change both together. `allowBuilds` follows the rules under Pins.
- `trustPolicyExclude` lists the exact `name@version` of each package pnpm refuses, never a name alone: `vercel` and its native binaries `@vercel/vc-native-*`. pnpm skips a refused optional dependency without an error, and the CLI then downloads the binary at run time; `pnpm install --reporter=ndjson` shows the skipped ones (`pnpm:skipped-optional-dependency`).
- With every Vercel update, move the exact versions in `trustPolicyExclude` along. Renovate updates the folder as one group, "Vercel CLI"; its lockfile update fails until the versions are moved. `scripts/deploy-tools.test.ts` checks the settings, the exact versions and that the lockfile holds the Linux x64 binary of the deploy runners.

## Imports

- Inside a package, import through its alias, the `imports` field of its `package.json`: `#/…` for the source root (`src/app` in `apps/web`), `#test/…` for shared test helpers (`apps/api` also has `#scripts/…`, `apps/web` has `#storybook/…`). Never `./` or `../`, never a file extension. Node, TypeScript and the bundlers resolve these subpath imports natively, so the API runs from `dist/` without a bundler.
- In a package that builds (`apps/api`, `packages/shared`), `#/*` resolves to `src/*.ts` under the `@wegweiser/source` condition (tests, type checks, the web build and Storybook, `db:generate`) and to `dist/*.js` for Node.
- A new Angular build configuration (`conditions` in `angular.json`) or a new Vite, Vitest or Node consumer of the sources must carry the `@wegweiser/source` condition, or it reads `dist/`.
- `vp check` enforces this (`no-restricted-imports`). Only an import of a non-TypeScript file or of another package's file may stay relative, with a disable comment that gives the reason.

## Commits and changesets

- Conventional Commits per `@mheob/commitlint-config`: lowercase type, optional scope, description at most 50 characters, starting lowercase, no period at the end, header at most 72 characters. `pnpm commit` starts czg; the Git hooks (`.vite-hooks/`) run `vp staged` and Commitlint. Never skip them.
- Every user-facing change gets a changeset (`pnpm changeset`, English). Never edit a `version` or a `CHANGELOG.md` by hand.

## Keeping the docs current

A change to commands, setup, conventions, architecture or operations updates `README.md`, `docs/operations.md`, `AGENTS.md`, `docs/agents/` and `.github/CONTRIBUTING.md` in the same pull request. The spec and the plans are in `docs/superpowers/`.
