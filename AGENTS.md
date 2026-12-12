# WEGweiser

Internal, non-public web app of the Verwaltungsbeirat (advisory board) of a WEG (homeowners' association). It replaces Asana, Google Drive, e-mail scheduling and the board's calendar with one shared system for the board (Beirat) and the property management (Hausverwaltung, HV). It will run at `beirat.weg-ths.de`. The public site at `weg-ths.de` is a separate, later project. Operator: Alex, chairman of the board.

## Source of truth

- Design: `docs/superpowers/specs/2026-12-01-wegweiser-design.md` (approved). Read it before any work. Section 9 lists the open decisions; do not guess them, ask Alex.
- Plans: `docs/superpowers/plans/`, one per stage (stage 1 is split into 1a, 1b and 1c). Plan 0 (`2026-12-05-stage-0-repository-foundation.md`) runs first and sets up the repository tooling.

## Language

- Code, comments, commit messages and repository docs are English.
- All user-facing text is German: clear, factual, no jargon, no emojis. Address by role: Beirat = informal "du", HV, owners and guests = formal "Sie".

## Stack and constraints

- TypeScript, hosted on Vercel (Pro plan, functions in `fra1`), decided by Alex on 2026-12-12:
  - Frontend: Angular SPA (standalone, zoneless, signals), no SSR.
  - API: NestJS, with validation on every route; the web app calls it through a typed client.
  - Database: Postgres at Neon in Frankfurt (via the Vercel Marketplace), with Drizzle.
  - Files: Vercel Blob in Frankfurt, behind the app's own storage interface.
  - Scheduling: Vercel Cron Jobs call protected API endpoints.
  - A Docker image of the app is built and smoke-tested in CI, so the app can move to an EU host at any time.
  - Layout: pnpm workspace (strict catalog, plan 0) with `apps/api`, `apps/web`, `packages/shared`, `tools`, `e2e`.
- Keep schema, data access and file storage behind thin layers (`apps/api/src/db/`, a storage interface) and use no Vercel-specific runtime APIs in business logic, so the app runs the same in the Docker image and can move to an EU host if Vercel or Neon cannot meet EU residency or the data processing agreement (decided by Alex).
- Repository tooling (Vite+, hooks, Commitlint, CI, dependency and security services, license) is defined in plan 0; [README.md](README.md) explains how to use it and [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md) the workflow.
- Budget: under 25 EUR per month; Vercel Pro takes about 20 USD of it, so database and file storage stay on free or very cheap tiers. Prefer low maintenance.
- Two-factor authentication is mandatory. Sign-in only by admin invitation.
- Amounts (costs, reserve) are visible only to the roles Beirat and HV.
- Audit history of costs, resolutions, approvals, rights and reserve corrections is append-only. Documents have retention periods with automatic deletion.
- Deadlines are always concrete dates, never ranges.

## Toolchain

- Vite+ (`vp`) is the toolchain: `vp check` (format, lint, types), `vp test`, `vp staged`. Configure it only in `vite.config.ts`. Vite+ owns oxlint and oxfmt: do not add them as direct dependencies.
- pnpm comes from `packageManager`, Node from `engines.node` in `package.json` (there is no `.node-version`).
- `catalogMode: strict`: every dependency is `"catalog:"`, versions live only in `pnpm-workspace.yaml`. After touching dependencies run `pnpm check:catalog`.
- Always use the newest stable version of Node, pnpm and every dependency. An older one needs a reason as a comment at its catalog entry.
- Do not weaken `minimumReleaseAge`, `trustPolicy`, `strictDepBuilds` or `blockExoticSubdeps` in `pnpm-workspace.yaml`. GitHub Actions are pinned by commit SHA.
- Root config files stay few: `commitlint.config.ts`, `sonar-project.properties`, `.cspell.json`, `.codebook.toml`, `tsconfig.json`. The rest lives in `.github/` and `.claude/`.
- Prose is spell-checked (`pnpm cspell`). Add a legitimate word to `.cspell.json` or `.codebook.toml`, then run `pnpm cspell:sync`.

## Where to read more

- Read [docs/agents/ui.md](docs/agents/ui.md) when you touch anything the user sees (components, styles, templates, logos, colors). Its design system, logo and accessibility rules are binding.
- Read [docs/agents/testing.md](docs/agents/testing.md) when you add or change a route, a component, a user flow or a test setup, or touch Storybook.

## Working rules

- Test first, small commits, Conventional Commits per `@mheob/commitlint-config`: lowercase type, optional scope, description at most 50 characters, starting lowercase, no period at the end, header at most 72 characters. `pnpm commit` starts czg; the Git hooks (`.vite-hooks/`) run `vp staged` and Commitlint. Never skip them.
- `main` is protected: no direct pushes, by anyone. Every change, including docs, goes through a pull request from a branch (`feat/…`, `fix/…`, `docs/…`). Never push to `main` and never force-push shared branches.
- Testing: all layers from the start. Run `pnpm run ci` before you open a pull request.
- The repository is public on GitHub:
  - No secrets in the repository; local values go in `.env` (ignored; `.env.example` lists the names).
  - Fixtures, stories and tests use invented example data only: no real names of owners, residents or HV staff, no real amounts.
  - Workflows use minimal `permissions` and never `pull_request_target`.
  - The app itself stays non-public behind sign-in.
- Every user-facing change gets a changeset (`pnpm changeset`, English). Never edit a `version` or a `CHANGELOG.md` by hand.
- Ask Alex before deciding anything listed in section 9 of the design.

## Keeping the docs current

A change to commands, setup, conventions, architecture or operations updates `README.md`, `AGENTS.md` and `.github/CONTRIBUTING.md` in the same pull request. The spec and the plans are in `docs/superpowers/`.
