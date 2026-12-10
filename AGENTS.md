# WEGweiser

Internal, non-public web app of the Verwaltungsbeirat (advisory board) of a WEG (homeowners' association). It replaces Asana, Google Drive, e-mail scheduling and the board's calendar with one shared system for the board (Beirat) and the property management (Hausverwaltung, HV). It will run at `beirat.weg-ths.de`. The public site at `weg-ths.de` is a separate, later project. Operator: Alex, chairman of the board.

## Source of truth

- Design: `docs/superpowers/specs/2026-12-01-wegweiser-design.md` (approved). Read it before any work. Section 9 lists the open decisions; do not guess them, ask Alex.
- Plans: `docs/superpowers/plans/`. The work is split into six stages (foundation, tasks, appointments, meetings and protocols, approval flows, long-term planning), each with its own plan. Stage 1 is split into 1a (skeleton and tests), 1b (sign-in, invitation, roles) and 1c (history, notifications, scheduling). Plan 0 (`2026-12-05-stage-0-repository-foundation.md`) runs first and sets up the repository tooling.

## Language

- Code, comments, commit messages and repository docs are English.
- All user-facing text is German: clear, factual, no jargon, no emojis. Address by role: Beirat = informal "du", HV, owners and guests = formal "Sie".

## Stack and constraints

- TypeScript on Cloudflare (Workers, D1, R2, Cron Triggers), decided with Alex on 2026-12-02:
  - Frontend: Angular SPA (standalone, zoneless, signals), no SSR.
  - API: Hono, with Zod validation on every route; the web app calls it via the typed RPC client `hc<AppType>`.
  - Database: Drizzle on D1, created with the EU jurisdiction.
  - Hosting: one Worker serves `/api/*` and the Angular build as static assets.
  - Layout: pnpm workspace (strict catalog, plan 0) with `apps/api`, `apps/web`, `packages/shared`, `tools`, `e2e`.
- Keep schema and data access behind a thin layer (`apps/api/src/db/`) so the app can move to an EU managed host if Cloudflare cannot meet EU residency or the data processing agreement (decided by Alex). Hono also runs on Node.
- Repository tooling (plan 0, modeled on the `vereinsbote` repo): Node 26, pnpm with a strict catalog, Vite+ (oxlint, oxfmt) for the repository and the Angular CLI for the app, git hooks, Commitlint, cspell and Codebook, Changesets, Renovate, Kodiak, CODEOWNERS, Snyk, Socket Security, SonarQube Cloud, cve-lite. If the Angular and Vite+ spike fails, fall back to oxlint, oxfmt and classic Vitest. License: MIT. Sentry is decided later.
- Budget: under 25 EUR per month, aim for about 5 EUR. Prefer low maintenance.
- Two-factor authentication is mandatory. Sign-in only by admin invitation.
- Amounts (costs, reserve) are visible only to the roles Beirat and HV.
- Audit history of costs, resolutions, approvals, rights and reserve corrections is append-only. Documents have retention periods with automatic deletion.
- Deadlines are always concrete dates, never ranges.

## Where to read more

- Read [docs/agents/ui.md](docs/agents/ui.md) when you touch anything the user sees (components, styles, templates, logos, colors). Its design system, logo and accessibility rules are binding.

## Working rules

- Test first, small commits, Conventional Commits.
- Every pull request needs an issue that exists before the PR (`Closes #n` in the PR description). If there is none, create it first; if you are unsure whether to create one, ask Alex. A brainstorming, a design (spec) or a plan that yields a sensible unit of work gets an issue too, without asking. Write issues in English.
- Granularity: one issue and one pull request per plan. The plan's tasks are a checklist in the issue, never issues of their own. If a plan is split into sub-plans (for example plan 6 into 6a and 6b), each sub-plan gets its own issue and its own pull request. Owner steps and decisions that block a plan are separate issues (labels `ops 🛠️`, `decision ⚖️`).
- When work on an issue starts, move it to "In Progress" on the project board (https://github.com/users/mheob/projects/4) before the first change. New issues arrive as "Todo" and closing sets "Done" automatically, so only the start is manual.
- `main` is protected: no direct pushes, by anyone. Every change, including docs, goes through a pull request from a branch (`feat/…`, `fix/…`, `docs/…`). Never push to `main` and never force-push shared branches.
- Testing (Alex wants all layers from the start):
  - Every API route has Vitest tests running in workerd.
  - Every UI component has a Storybook story with a `play` function. Its axe check runs in light and dark.
  - Every user flow has a Playwright test, including axe in light and dark.
  - Web logic has Vitest unit tests via `ng test`.
  - `pnpm run ci` runs what the CI test jobs run (the PR-only and network checks stay in the CI `check` job). After each deploy, the Playwright tests tagged `@smoke` run end to end against the deployed app.
- The repository is public on GitHub. Storybook runs as its own Worker `wegweiser-storybook` behind Cloudflare Access (one-time PIN to listed e-mail addresses), and its workflow refuses to deploy while Access is off:
  - No secrets in the repository; local values go in `.dev.vars`.
  - Fixtures, stories and tests use invented example data only: no real names of owners, residents or HV staff, no real amounts.
  - Workflows use minimal `permissions` and never `pull_request_target`.
  - The app itself stays non-public behind sign-in.
- Ask Alex before deciding anything listed in section 9 of the design.
