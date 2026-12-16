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

## Imports

- Inside a package, import through its alias, the `imports` field of its `package.json`: `#/…` for the source root (`src/app` in `apps/web`), `#test/…` for shared test helpers (`apps/api` also has `#scripts/…`, `apps/web` has `#storybook/…`). Never `./` or `../`, never a file extension. Node, TypeScript and the bundlers resolve these subpath imports natively, so the API runs from `dist/` without a bundler.
- In a package that builds (`apps/api`, `packages/shared`), `#/*` resolves to `src/*.ts` under the `@wegweiser/source` condition (tests, type checks, the web build and Storybook, `db:generate`) and to `dist/*.js` for Node.
- A new Angular build configuration (`conditions` in `angular.json`) or a new Vite, Vitest or Node consumer of the sources must carry the `@wegweiser/source` condition, or it reads `dist/`.
- `vp check` enforces this (`no-restricted-imports`). Only an import of a non-TypeScript file or of another package's file may stay relative, with a disable comment that gives the reason.

## Commits and changesets

- Conventional Commits per `@mheob/commitlint-config`: lowercase type, optional scope, description at most 50 characters, starting lowercase, no period at the end, header at most 72 characters. `pnpm commit` starts czg; the Git hooks (`.vite-hooks/`) run `vp staged` and Commitlint. Never skip them.
- Every user-facing change gets a changeset (`pnpm changeset`, English). Never edit a `version` or a `CHANGELOG.md` by hand.

## Keeping the docs current

A change to commands, setup, conventions, architecture or operations updates `README.md`, `AGENTS.md`, `docs/agents/` and `.github/CONTRIBUTING.md` in the same pull request. The spec and the plans are in `docs/superpowers/`.
