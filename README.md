# WEGweiser

Internal web app of the Verwaltungsbeirat (advisory board) of a WEG (Wohnungseigentümergemeinschaft - homeowners' association). It brings tasks, appointments, meetings and long-term planning for the board and the property management into one place.

The app is not public: only people an admin invited can sign in. This repository is public, and every change goes through a pull request. The design is the [spec](docs/superpowers/specs/2026-12-01-wegweiser-design.md); the plans are next to it in `docs/superpowers/`.

## Workspace

| Folder | Content |
| --- | --- |
| `apps/web` | Angular app |
| `apps/api` | NestJS API, every route under `/api`; the sign-in runs on [Better Auth](https://www.better-auth.com) at `/api/auth/*` |
| `packages/shared` | Zod schemas, the API contract of both apps |
| `tools` | Design tooling |
| `e2e` | Playwright end-to-end tests |

Production runs on Vercel, with the database at Neon. A Docker image of the app keeps it ready to move to an EU host.

## Requirements

- Node.js 26 (`engines.node` in `package.json`) and pnpm 12 (`packageManager`)
- [Vite+](https://viteplus.dev) with its CLI `vp`
- Docker with Compose, for the local database and the end-to-end tests

## Local development

```sh
pnpm install
pnpm run gen
cp .env.example .env
docker compose up -d db
pnpm --filter @wegweiser/shared build
```

Set `AUTH_SECRET` in `.env` (`openssl rand -base64 32`): the API does not start without it. Build `@wegweiser/shared` again after changing it.

Start the API (port 3000) and the web app (<http://localhost:4200>, forwards `/api` to the API), each in its own terminal:

```sh
pnpm --filter @wegweiser/api dev
pnpm --filter @wegweiser/web start
```

A fresh database needs a first admin. Build the API, migrate the database and invite yourself with invented data, then open the printed link and set up a passkey, or a password with an authenticator app:

```sh
pnpm --filter @wegweiser/api build
pnpm --filter @wegweiser/api exec node --env-file=../../.env dist/db/migrate.js
pnpm --filter @wegweiser/api exec node --env-file=../../.env dist/cli/invite-first-admin.js --name 'Erika Beispiel' --email erika@example.org
```

## Commands

| Task | Command |
| --- | --- |
| Format, lint and types | `pnpm check` (`vp check --fix` fixes what it can) |
| Unit tests: scripts, shared, tools and API | `pnpm test` |
| Web unit tests | `pnpm --filter @wegweiser/web test` |
| Component tests: every story in light and dark | `pnpm --filter @wegweiser/web run test:stories` |
| End-to-end tests against the Docker image | `pnpm --filter @wegweiser/e2e run test:e2e` |
| Everything CI runs, before every pull request | `pnpm run ci` |
| Commit with czg | `pnpm commit` |
| Add a changeset | `pnpm changeset` |

`pnpm run ci` needs Docker, the ports 5432 and 8080 free and Playwright's Chromium (`pnpm --filter @wegweiser/web exec playwright install chromium`). Always use `run`: `pnpm ci` is pnpm's built-in clean install. A change is done when `vp check` reports 0 errors and 0 warnings and the tests pass.

## Documentation

- [CONTRIBUTING.md](.github/CONTRIBUTING.md): workflow, commits and pull requests
- [AGENTS.md](AGENTS.md) and [docs/agents/](docs/agents/): the rules for code, for agents and humans alike
- [docs/operations.md](docs/operations.md): all commands, environment variables, CI, deployment, releases, security scanning and repository settings

## Security

Please report vulnerabilities privately, not in a public issue: see [SECURITY.md](.github/SECURITY.md).

## License

[MIT](LICENSE)
