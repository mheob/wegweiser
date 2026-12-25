# WEGweiser

Internal, non-public web app of the Verwaltungsbeirat (advisory board) of a WEG (homeowners' association). It replaces Asana, Google Drive, e-mail scheduling and the board's calendar with one shared system for the board (Beirat) and the property management (Hausverwaltung, HV). It will run at `beirat.weg-ths.de`. The public site at `weg-ths.de` is a separate, later project. Operator: Alex, chairman of the board.

## Source of truth

- Design: `docs/superpowers/specs/2026-12-01-wegweiser-design.md` (approved). Read the sections that cover your task before you plan or change product behavior. Section 9 lists the open decisions; do not guess them, ask Alex.
- Plans: `docs/superpowers/plans/`, one per stage or topic (stage 1 is split into 1a, 1b and 1c). Plan 0 (`2026-12-05-stage-0-repository-foundation.md`) covers the repository tooling.

## Language

- Code, comments, commit messages and repository docs are English.
- Visible text is a message key; German is the source language (clear, factual, no jargon, no emojis). Everyone is addressed with "du", several people with "ihr"; there is no "Sie".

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
- Repository tooling (Vite+, hooks, Commitlint, CI, dependency and security services, license) is defined in plan 0; [README.md](README.md) and [docs/operations.md](docs/operations.md) explain how to use it.
- Budget: under 25 EUR per month; Vercel Pro takes about 20 USD of it, so database and file storage stay on free or very cheap tiers. Prefer low maintenance.
- Two-factor authentication is mandatory. Sign-in only by admin invitation.
- Amounts (costs, reserve) are visible only to the roles Beirat and HV.
- Audit history of costs, resolutions, approvals, rights and reserve corrections is append-only. Documents have retention periods with automatic deletion.
- Deadlines are always concrete dates, never ranges.

## Where to read more

- Read [docs/agents/ui.md](docs/agents/ui.md) when you touch anything the user sees (components, styles, templates, logos, colors). Its design system, logo and accessibility rules are binding.
- Read [docs/agents/i18n.md](docs/agents/i18n.md) when you add or change visible text.
- Read [docs/agents/testing.md](docs/agents/testing.md) when you add or change a route, a component, a user flow or a test setup, or touch Storybook.
- Read [docs/agents/help.md](docs/agents/help.md) when you add or change a feature people see: it brings its guide, glossary terms and hints.
- Read [docs/agents/security.md](docs/agents/security.md) when you touch headers, cookies, sign-in, sessions, roles, rights, uploads or a new route.
- Read [docs/agents/tooling.md](docs/agents/tooling.md) when you add or update a dependency, change a config file, a script, a Git hook or a workflow, or write a commit or a changeset.

## Working rules

- Test first, small commits, Conventional Commits.
- `main` is protected: no direct pushes, by anyone. Every change, including docs, goes through a pull request from a branch (`feat/…`, `fix/…`, `docs/…`). Never push to `main` and never force-push shared branches.
- Testing: all layers from the start. Run `pnpm run ci` before you open a pull request.
- The repository is public on GitHub:
  - No secrets in the repository; local values go in `.env` (ignored; `.env.example` lists the names).
  - Fixtures, stories and tests use invented example data only: no real names of owners, residents or HV staff, no real amounts.
  - Workflows use minimal `permissions` and never `pull_request_target`.
  - The app itself stays non-public behind sign-in.
- Ask Alex before deciding anything listed in section 9 of the design.
