# Stage 0: Repository Foundation – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public repository with the same tooling, review gates and supply-chain protection as Alex's other repositories (`vereinsbote` is the closest model), in place before any application code exists.

**Architecture:** A pnpm workspace with a strict catalog. Vite+ (`vp`) runs format, lint and staged checks for the whole repository. Git hooks, Commitlint and Changesets control commits and versions. GitHub Actions run the jobs `check` and `sonar` on every pull request and on every push to `main`. Renovate keeps dependencies and action pins current, and Kodiak merges green pull requests. Snyk, Socket Security, SonarQube Cloud, cve-lite and GitHub secret scanning watch the code and the dependencies. The Angular app itself arrives in plan 1a; this plan only proves that the Angular CLI and Vite+ work side by side (Task 3).

**Tech Stack:** Node 26, pnpm 12, Vite+ with oxlint and oxfmt and the `@mheob/oxlint-config` and `@mheob/oxfmt-config` presets, TypeScript, Changesets with `@mheob/changeset-changelog`, Commitlint with `@mheob/commitlint-config`, czg, cve-lite, GitHub Actions, Renovate with `github>mheob/renovate-config`, Kodiak (shared config in `mheob/.github`).

**Spec:** `docs/superpowers/specs/2026-12-01-wegweiser-design.md`

**Model repositories** (read them when a task says "as in vereinsbote"): the `vereinsbote` repository (root config, hooks, workflows, README sections "Security scanning", "Releases", "Supply-chain security", "Contributing and merging"), the `tsg-irlich-web` repository (`.editorconfig`), the `kurze-url` repository (secret scan). These repositories are checked out next to this one. Copy structure, not project-specific content.

**Order:** This plan runs before plan 1a. Plan 1a is then reduced: it no longer sets up npm, ESLint, Prettier, Dependabot or a CI of its own (see "Effects on plan 1a").

## Decisions taken with Alex (2026-12-05)

- **Toolchain:** Vite+ for repository tooling, the Angular CLI for the app (build, dev server, unit tests). angular-eslint lints Angular templates, because oxlint does not. A spike (Task 3) confirms this before it is locked in. **Fallback, decided by Alex:** oxlint and oxfmt stay, run directly (no Vite+ wrapper), with classic Vitest. Hooks, staged checks and scripts are then wired by hand around those tools.
- **License:** MIT.
- **Sentry:** decided later. It is not part of this plan or of plan 1a until Alex decides.
- **Tools that need an owner step:** GitHub App `mheob-helper`, Renovate, Kodiak, Snyk, Socket Security, SonarQube Cloud.
- **Root layout and tool packages (2026-12-12):** `oxlint` and `oxfmt` are not direct dependencies; `vite-plus` brings them and the peers of the `@mheob` configs resolve to its instances. Few config files in the root: `commitlint.config.ts`, `sonar-project.properties`, `.cspell.json`, `.codebook.toml` (hidden) and `tsconfig.json` (type checks the root scripts and configs, Alex, 2026-12-12) stay there. `renovate.json` and `SECURITY.md` move to `.github/`, `CONTRIBUTING.md` to `.github/CONTRIBUTING.md`, `CLAUDE.md` to `.claude/CLAUDE.md` (importing `@../AGENTS.md`). There is no `.node-version`: the Node major lives in `engines.node` of `package.json`. There is no `.snyk` while it has nothing to ignore.

## Global Constraints

- Code, comments, commit messages and repository docs are English.
- **Pull requests only:** `main` accepts no direct pushes. This plan is implemented on branches (`chore/…`) and merged by pull requests. Commit messages follow Conventional Commits with `@mheob/commitlint-config`: lowercase type, optional scope, description at most 50 characters, lowercase start, no trailing period, header at most 72 characters.
- Every external dependency is `"catalog:"`; versions live only in `pnpm-workspace.yaml`. Always the newest stable version of Node, pnpm and every dependency. An older version needs a reason in a comment at the catalog entry.
- pnpm supply-chain settings, as in vereinsbote: `catalogMode: strict`, `strictDepBuilds: true` with an explicit `allowBuilds`, `blockExoticSubdeps: true`, `trustPolicy: no-downgrade`, `minimumReleaseAge: 1440` (with `@mheob/*` excluded).
- GitHub Actions are pinned to the commit SHA of their release with a version comment (`uses: owner/action@<sha> # vX.Y.Z`). Workflows declare `permissions: contents: read` unless a job needs more, never use `pull_request_target`, and use `persist-credentials: false` on checkout (the release job is the one documented exception).
- No secrets in the repository. The repository is public, so tests, fixtures and docs use invented data only.
- The release pull request is opened by the GitHub App `mheob-helper`, never with the owner's token, so that a code owner's approval is the release gate.
- Docs that change with a task (README, CONTRIBUTING, AGENTS) change in the same pull request.

## Review Focus

1. **Hooks must not weaken CI.** Hooks are skipped when `CI` is set; CI itself runs every check the hooks run. A test fails if `ci.yml` lacks one of: `vp check`, `check:catalog`, `cve`, Commitlint on pull requests.
2. **A commit message that bypasses the hook.** A pull request with a bad commit message fails the CI Commitlint step (the hook can be skipped with `--no-verify`).
3. **A dependency outside the catalog.** `check:catalog` fails for a `package.json` with a literal version range, a `^` in a workspace dependency, or a missing `catalog:`.
4. **A freshly published malicious version.** `minimumReleaseAge` and `trustPolicy` are set; `pnpm install --frozen-lockfile` is the only install CI runs.
5. **Release without review.** The ruleset requires code-owner review, and the `mheob-helper` app is not on the bypass list. Checked by reading the ruleset back from the API in Task 10.

---

### Task 1: Workspace root

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `.editorconfig`, `tsconfig.base.json`, `tsconfig.json` (root scripts and configs, extends `tsconfig.base.json`), `scripts/check-catalog.ts`
- Modify: `.gitignore` (add `node_modules`, `dist`, `.angular`, `.vercel`, `coverage`, `.cache`, `test-results`, `playwright-report`, `storybook-static`, `.env*` with `!.env.example`, `.superpowers/`, `.DS_Store`)
- Test: `scripts/check-catalog.test.ts`

**Interfaces:**
- Produces: `checkCatalog(manifests: { path: string; json: unknown }[]): string[]`, which returns one line per violation; `scripts/check-catalog.ts` run directly prints them and exits 1 when any exist. Allowed specs: `catalog:`, `catalog:<name>`, `workspace:*`.
- Root scripts used by later tasks: `check` (`vp check`), `check:catalog`, `cve`, `test`, `changeset`, `version-packages`, `release`, `commit`, `prepare` (`vp config`).
- Root `package.json` is `private`, `type: module`, `engines.node` set to the Node major (`^26.0.0`; there is no `.node-version`), `packageManager` set to the pnpm version in use, `license: MIT`.

- [ ] **Step 1: Write the failing test** `scripts/check-catalog.test.ts` with these cases:
  - "accepts catalog and workspace specs": `{ dependencies: { zod: 'catalog:', '@wegweiser/shared': 'workspace:*' } }` gives `[]`.
  - "reports a literal range": `{ devDependencies: { zod: '^4.0.0' } }` gives one line that contains the path and `zod`.
  - "checks all four dependency fields": a violation in `peerDependencies` and in `optionalDependencies` is reported.
  - "ignores a manifest without dependencies": `{ name: 'x' }` gives `[]`.
- [ ] **Step 2: Install the test tooling.** Write `package.json` and `pnpm-workspace.yaml` by hand (no `pnpm init`). Workspace globs: `apps/*`, `packages/*`, `e2e`, `tools`. `scripts/` is not a package; the root runs it directly. Take versions from the newest stable (`pnpm view <pkg> version`). Put `vite-plus`, `typescript`, `@types/node` into the catalog.
- [ ] **Step 3: Run the test.** `pnpm exec vp test run scripts/check-catalog.test.ts`. Expected: FAIL, because the module does not exist.
- [ ] **Step 4: Implement** `checkCatalog` and the CLI in `scripts/check-catalog.ts` as in vereinsbote (same behavior, new test file). Copy `pnpm-workspace.yaml` supply-chain settings from the Global Constraints.
- [ ] **Step 5: Run the test again.** Expected: PASS. Then `pnpm install` and `pnpm check:catalog` (exit 0).
- [ ] **Step 6: Commit.** `chore: set up pnpm workspace and catalog check`

### Task 2: Vite+ quality gate

**Files:**
- Create: `vite.config.ts`
- Modify: `package.json`, `pnpm-workspace.yaml` (catalog: `@mheob/oxlint-config`, `@mheob/oxfmt-config`; oxlint and oxfmt come with vite-plus)

**Interfaces:**
- Consumes: Task 1 workspace.
- Produces: `vp check` (format, lint with `typeAware` and `typeCheck`, types) and `vp staged` configured in the root `vite.config.ts`: `fmt` from `@mheob/oxfmt-config` with ignore patterns `**/CHANGELOG.md`, `docs/superpowers/**` (plans keep their code samples), `**/dist/**`, `**/.angular/**`; `lint` extends `@mheob/oxlint-config` base configs; `staged: { '*': 'vp check --fix', '**/package.json': 'pnpm check:catalog' }`.

- [ ] **Step 1: Write the failing check.** Create `scripts/example.ts` containing `export const x = {a:1}` (bad format) and run `pnpm exec vp check`. Expected: FAIL with a format error. This proves the gate catches problems.
- [ ] **Step 2: Write `vite.config.ts`** as described above. Do not add `eslint`, `prettier`, `husky` or `lefthook`.
- [ ] **Step 3: Run `pnpm exec vp check --fix`.** Expected: the example file is formatted and the run reports 0 errors and 0 warnings. Delete `scripts/example.ts`, run `pnpm check` again, expected PASS on the repository (docs are ignored per the config, `README.md`, `AGENTS.md` and `.claude/CLAUDE.md` are checked).
- [ ] **Step 4: Commit.** `chore: add vite+ format and lint gate`

### Task 3: Spike – Angular CLI and NestJS next to Vite+

This task decides Alex's toolchain answer. It produces a decision record and no application code. Do it on a throwaway branch `spike/angular-vite-plus`, and merge only the record.

**Files:**
- Create: `docs/superpowers/decisions/2026-12-05-angular-with-vite-plus.md`

**Pass criteria (all must hold):**
1. `pnpm install` works with the catalog, strict builds and `minimumReleaseAge`, with a generated Angular app in `apps/web` (`ng new web --directory apps/web --style css --routing --ssr false --skip-git --skip-install`, then catalog entries for its dependencies).
2. Node 26 (Alex's preference, `engines.node`) is inside Angular's supported range (`@angular/core` `engines`) and works for `ng build` and `ng test`. If not, record the newest Node that does, and **stop and ask Alex** before lowering the repository's Node version.
3. `ng build` and `ng test --watch=false` pass **with** the `vite@*`/`vitest@*` overrides that Vite+ needs. If they only pass without overrides, record which override is skipped and what that costs (`check:vite-plus` then does not apply).
4. `vp check` reports no errors for the Angular sources (decorators, signals) and `oxfmt` leaves the generated templates and styles stable on a second run (no endless diffs). If formatting fights the Angular style guide, set the needed `fmt` option (for example quote style) in the root config.
5. Template linting works with one deliberate error in one `.html` template. Try oxlint first: load `angular-eslint` through oxlint's `jsPlugins` (alpha). Template rules need `@angular-eslint/template-parser`, and oxlint's docs do not say that custom parsers are supported, so this may fail. If oxlint cannot lint the template, use plain `eslint` with `angular-eslint` for `*.html` only (its config sits next to the app and pulls no TypeScript rules; oxlint covers those). Record which route works. If `jsPlugins` works for the TypeScript-side Angular rules (components, signals), enable those in oxlint as well.
6. `vp staged` formats a changed `.ts` and a changed `.html` file.
7. A minimal NestJS app in `apps/api` (generated with the Nest CLI, then catalog entries for its dependencies) builds with the Nest CLI, passes `vp check` (decorators), and one Vitest test that boots a module through Nest's dependency injection runs under `vp test`. Decorator metadata needs a compiler that emits it (for example `unplugin-swc`); record which one works. Node 26 must be inside NestJS's supported range too. This was added after Alex moved the backend to NestJS (2026-12-12).

- [ ] **Step 1: Run the seven checks** and write each result (pass, fail, workaround) into the decision record.
- [ ] **Step 2: Decide.** If all pass or have a recorded workaround: the record says "Vite+ for the repository, Angular CLI for the app" and lists the exact catalog, override and config lines plan 1a must use, including the NestJS compiler, module format and Vitest setup for `apps/api`. If criterion 3 or 4 fails without a workaround: the record says "no Vite+" and Task 2 and Task 4 are redone with oxlint, oxfmt and classic Vitest, without the Vite+ wrapper. Alex has already approved this fallback, so no further question is needed, but the record names what changed (hook runner, `staged` replacement, `vp test` replacement).
- [ ] **Step 3: Commit only the record.** `docs: record angular and vite+ decision`

### Task 4: Hooks and commit style

**Files:**
- Create: `.vite-hooks/pre-commit`, `.vite-hooks/commit-msg`, `.vite-hooks/pre-push`, `commitlint.config.ts`
- Modify: `package.json` (`commit`: `czg`, `prepare`: `vp config`; dev dependencies via catalog: `@commitlint/cli`, `@mheob/commitlint-config`, `czg`, `cve-lite-cli`)
- Test: `scripts/commitlint.test.ts`

**Interfaces:**
- Produces: `pre-commit` runs `vp staged`; `commit-msg` runs `pnpm exec commitlint --edit "$1"`; `pre-push` exits 0 when `CI` is set, else runs `pnpm exec changeset status --since=origin/main` and `pnpm run cve`. Root script `cve`: `cve-lite . --fail-on high --verbose --cache-dir .cache/cve-lite`.

- [ ] **Step 1: Write the failing test** `scripts/commitlint.test.ts`, using `@commitlint/lint` with the config from `commitlint.config.ts`:
  - accepts `feat(api): add health endpoint`
  - accepts `chore: set up pnpm workspace`
  - rejects `Feat: Add thing` (type and description case)
  - rejects a description that ends with a period
  - rejects a header longer than 72 characters
  - rejects a description longer than 50 characters
- [ ] **Step 2: Run the test.** Expected: FAIL because the config file is missing.
- [ ] **Step 3: Implement** `commitlint.config.ts` as `export { default } from '@mheob/commitlint-config';` and the three hooks as in vereinsbote.
- [ ] **Step 4: Run the test again.** Expected: PASS. Then run `pnpm prepare` and make a trial commit with a bad message; expected: the hook refuses it.
- [ ] **Step 5: Commit.** `chore: add git hooks and commitlint`

### Task 5: Spell check and editor settings

**Files:**
- Create: `.cspell.json`, `.codebook.toml`, `scripts/spell-words.ts`, `scripts/sync-spell-words.ts`, `.openidea/.gitignore`, `.openidea/settings.toml`
- Modify: `package.json` (`cspell`: `node scripts/sync-spell-words.ts --check && cspell .`, `cspell:sync`: `node scripts/sync-spell-words.ts && vp fmt .cspell.json .codebook.toml`; catalog entries `cspell`, `@cspell/dict-de-de`, `smol-toml`)
- Test: `scripts/spell-words.test.ts`

**Interfaces:**
- Produces:
  - `mergeWords(...lists: readonly (readonly string[])[]): string[]` in `spell-words.ts`: merges the lists, matches case-insensitively with the first spelling winning, sorted with `localeCompare(…, 'en')`.
  - `findMissingWords(known: readonly string[], merged: readonly string[]): string[]`: the words of `merged` that `known` lacks (case-insensitive).
  - `sync-spell-words.ts` (as in the `mheob/config` repo, file `scripts/sync-spell-words.ts`) keeps the `words` of `.cspell.json` (cspell, used by CI) and `.codebook.toml` (Codebook, used by the editor) identical. It merges, never replaces, because both editor integrations add words to their own file. `--check` only reports drift and exits 1.
- `.cspell.json`: `language` `en,de,lorem`, `import` `@cspell/dict-de-de/cspell-ext.json`, `ignorePaths` for `.git`, lock files, `**/node_modules`, `**/dist`, `**/.angular`, `**/coverage`, `.codebook.toml`, copied design files (`apps/web/src/design/**`) and font license texts. `.codebook.toml`: `dictionaries = ["de", "en_us"]`.
- `.openidea/.gitignore`: `/shelf/` and `/changelists.json` (per-user IDE state), so the rest of the folder is committed. `.openidea/settings.toml` is copied from the one in the `tsg-irlich-web` repository (oxfmt on save, the oxlint and oxfmt language servers through `vp`, and the `codebook-lsp` spelling server). If the Task 3 spike falls back from Vite+, the two `vp` servers change to the plain `oxlint` and `oxfmt` servers.

- [ ] **Step 1: Write the failing test** `scripts/spell-words.test.ts`:
  - "keeps the first spelling of a word": `mergeWords(['Beirat'], ['beirat'])` gives `['Beirat']`.
  - "sorts and removes duplicates across lists": `mergeWords(['b', 'a'], ['a', 'c'])` gives `['a', 'b', 'c']`.
  - "finds words missing from a list": `findMissingWords(['a'], ['a', 'B'])` gives `['B']`; the match is case-insensitive (`findMissingWords(['b'], ['B'])` gives `[]`).
- [ ] **Step 2: Run the test.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `spell-words.ts` and the CLI. Create `.cspell.json` and `.codebook.toml` with the same starter `words` (the tool names from the model repository: `commitlint`, `czg`, `kodiak`, `mheob`, `oxc`, `oxfmt`, `oxlint`, `pnpm`, `ruleset`, `vite`, plus `WEGweiser`, `Hausverwaltung` only if the German dictionary lacks it). Create the `.openidea` files.
- [ ] **Step 4: Run the test again, then the spell check.** `pnpm exec vp test run scripts/spell-words.test.ts` expects PASS. `pnpm cspell` on the repository, including `docs/` and the README, may report words. Add each legitimate word with `pnpm cspell:sync` after putting it in one of the two files, and fix real typos. Never silence a finding by ignoring a path that holds prose.
- [ ] **Step 5: Commit.** `chore: add cspell, codebook and editor settings`

### Task 6: Changesets

**Files:**
- Create: `.changeset/config.json`, `.changeset/README.md`
- Modify: `package.json` (`changeset`, `version-packages`: `changeset version && vp fmt <versioned package.json files>`, `release`: `changeset git-tag`)

**Interfaces:**
- Config as in vereinsbote: `"access": "restricted"`, `"baseBranch": "main"`, `"changelog": ["@mheob/changeset-changelog", { "repo": "mheob/wegweiser" }]`, `"commit": false`, `"privatePackages": { "tag": true, "version": true }`, `"updateInternalDependencies": "patch"`.
- The first versioned packages are `@wegweiser/api` and `@wegweiser/web` from plan 1a. They are released together: plan 1a adds `"fixed": [["@wegweiser/api", "@wegweiser/web"]]`. Nothing is published to npm.

- [ ] **Step 1: Write the config and the README** (copy `.changeset/README.md` from vereinsbote).
- [ ] **Step 2: Verify.** `pnpm exec changeset status --since=origin/main` exits 0 on a branch without package changes. Expected: PASS.
- [ ] **Step 3: Commit.** `chore: add changesets`

### Task 7: CI and release workflows

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/release.yml`

**Interfaces:**
- `ci.yml` job `check` (15 minutes): checkout with `fetch-depth: 0`, `voidzero-dev/setup-vp` (Node from `engines.node` in `package.json`, cache, `pnpm install --frozen-lockfile`), then `vp check`, `pnpm check:catalog`, `pnpm cspell`, `pnpm cve`, and on pull requests Commitlint over `base.sha..head.sha`. Concurrency cancels superseded runs except on `main`. Trigger `push` on `main` and `pull_request` (a branch with a pull request is checked once, by its pull_request run). Env `VP_GIT_HOOKS: "0"`.
- Plan 1a adds the jobs `test`, `build`, `e2e`; the SonarQube scan step moves into `test` (it needs coverage).
- `release.yml`: as in vereinsbote. A token from the GitHub App `mheob-helper` (`vars.BOT_CLIENT_ID`, `secrets.BOT_PRIVATE_KEY`, permissions `contents: write` and `pull-requests: write` only), `changesets/action` with `version-script: pnpm version-packages`, `publish-script: pnpm release`, commit message and PR title `chore(release): version packages`, `create-github-releases: true`, Git identity of the app's bot user. Runs on `push` to `main` with paths `.changeset/**`, `apps/**`, `pnpm-lock.yaml`, `.github/workflows/release.yml`, plus `workflow_dispatch`.

- [ ] **Step 1: Write a failing workflow test** `scripts/workflows.test.ts` that reads both files as text and asserts:
  - `ci.yml` contains `vp check`, `check:catalog`, `pnpm cspell`, `pnpm cve` and `commitlint --from`;
  - every `uses:` line in both files matches `@[0-9a-f]{40} # v`;
  - neither file contains `pull_request_target`;
  - both contain `permissions:` with `contents: read` at the top level.
- [ ] **Step 2: Run it.** Expected: FAIL (files missing).
- [ ] **Step 3: Write both workflows.** Take action SHAs from vereinsbote's workflows and confirm each is still the newest stable release (`gh api repos/<owner>/<repo>/releases/latest`); update the pins if not. Run `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12 .github/workflows/ci.yml .github/workflows/release.yml` (the upstream tool; the npm package `actionlint` is an outdated third-party wrapper).
- [ ] **Step 4: Run the test again.** Expected: PASS.
- [ ] **Step 5: Commit.** `ci: add check and release workflows`

### Task 8: Renovate, CODEOWNERS and security files

**Files:**
- Create: `.github/renovate.json`, `.github/CODEOWNERS`, `.github/SECURITY.md`, `sonar-project.properties`, `LICENSE`
- Delete: `renovate.json` (root)
- Modify: `.github/workflows/ci.yml` (job `sonar`)
- Test: `scripts/workflows.test.ts` (extended)

**Interfaces:**
- `.github/renovate.json` extends `github>mheob/renovate-config` and adds a group "vite-plus toolchain" for `vite-plus`, `@voidzero-dev/vite-plus-core`, `vitest`, `@vitest/coverage-v8` (with `separateMajorMinor: false`). The group follows the Task 3 decision record, which keeps it.
- `CODEOWNERS`: `* @mheob`.
- `.github/SECURITY.md`: as in vereinsbote, pointing to GitHub's private vulnerability reporting, supported versions "latest commit on `main`".
- No `.snyk` while nothing is ignored. The README says how to add one when Snyk needs an exception.
- `sonar-project.properties`: `sonar.organization=mheob`, `sonar.projectKey=mheob_wegweiser`, sources and exclusions to be extended by plan 1a. CI scan runs on pushes to `main` and on pull requests from this repository only (forks get no secrets), needs `SONAR_TOKEN`, and needs Automatic Analysis switched off.
- `LICENSE`: MIT, `Copyright (c) 2026 WEGweiser contributors`.

- [ ] **Step 1: Extend the workflow test:** `ci.yml` contains a `sonar` job guarded by the same-repository condition; `CODEOWNERS` contains `* @mheob`; `.github/renovate.json` extends `github>mheob/renovate-config`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Create the files** as listed. Validate Renovate with `npx --yes --package renovate -- renovate-config-validator .github/renovate.json`.
- [ ] **Step 4: Run the test again.** Expected: PASS.
- [ ] **Step 5: Commit.** `chore: add renovate, codeowners and security files`

### Task 9: Docs and agent rules

**Files:**
- Create: `README.md` (replaces the minimal one), `.github/CONTRIBUTING.md`, `docs/agents/tooling.md`
- Move: `CLAUDE.md` -> `.claude/CLAUDE.md` (content `@../AGENTS.md`); `.gitignore` ignores `.claude/settings.local.json` and `.claude/worktrees/`
- Modify: `AGENTS.md` (one pointer line to `docs/agents/tooling.md`, nothing else), `.gitignore`

**Interfaces:**
- `README.md`: purpose, setup (Node, pnpm, `pnpm install`, hooks), commands, CI jobs, "Spell check" (cspell in CI, Codebook in the editor, `pnpm cspell:sync`), "Security scanning" (cve-lite, SonarQube Cloud, Snyk, Socket), "Releases" (Changesets, `mheob-helper`, the code owner's approval as the release gate), "Supply-chain security" (pins, pnpm settings), "Contributing and merging" (Kodiak squash with PR title, `major ⚠️` blocks Kodiak, code-owner review). Each section follows the structure in vereinsbote, with WEGweiser's own names.
- `.github/CONTRIBUTING.md`: prerequisites, workflow (branch from `main`, test first, `vp check` and tests, changeset for user-facing changes, `pnpm commit`, pull request), commit style, pull request rules. Commit and pull request skills are global (Alex creates them outside this repository), so the repository has no `.claude/skills`. CONTRIBUTING describes the commit style only, and says nothing about co-author trailers.
- `docs/agents/tooling.md`: the toolchain rules (Vite+ is the toolchain, catalog rules, always newest stable, root config files), the commit-style and changeset rules and the "Keeping the docs current" rule, which names `README.md`, `AGENTS.md`, `docs/agents/` and CONTRIBUTING.
- `AGENTS.md`: stays as it is plus one pointer line under "Where to read more" (Alex, 2026-12-12: area rules live in `docs/agents/`, AGENTS.md stays small).

- [ ] **Step 1: Write the docs** as above. Check every command you name by running it once.
- [ ] **Step 2: Run `pnpm check`.** Expected: PASS, with README, CONTRIBUTING and AGENTS formatted by oxfmt.
- [ ] **Step 3: Commit.** `docs: add readme, contributing guide and agent rules`

### Task 10: Repository settings and the first pull request

**Files:** none (GitHub settings and the pull request).

- [ ] **Step 1: Owner prerequisites (Alex does these):**
  1. Install the GitHub App `mheob-helper` on `mheob/wegweiser` with repository permissions Contents and Pull requests (read and write). Create the Actions variable `BOT_CLIENT_ID` and the secret `BOT_PRIVATE_KEY`.
  2. Install Renovate, Kodiak, Snyk and Socket Security on the repository. In Snyk, import the repository.
  3. In SonarQube Cloud, import `mheob/wegweiser` into the organization `mheob` (key `mheob_wegweiser`), switch Automatic Analysis off, create a token and store it as the secret `SONAR_TOKEN`.
- [ ] **Step 2: Repository settings (Claude does these with `gh api`, after Alex's OK):** private vulnerability reporting on, secret scanning and push protection on, Dependabot alerts on and Dependabot security updates off (Renovate opens the security and version updates; Dependabot's "Bump …" commits would fail Commitlint and its runs get no `SONAR_TOKEN`; Alex, 2026-12-12), and the ruleset "main: pull requests only" updated to:
  - require a pull request, required approvals 0, **require review from code owners**, dismiss stale approvals on push, require approval of the most recent reviewable push;
  - required status checks `check` (the other jobs join in plan 1a);
  - blocks deletion and force pushes;
  - bypass list: the repository admin role with `bypass_mode: pull_request` only, so the owner merges own pull requests but cannot push directly; **`mheob-helper` is not on the list**.
- [ ] **Step 3: Read the ruleset back** (`gh api repos/mheob/wegweiser/rulesets/<id>`) and check that it says exactly that, in particular the bypass mode and the missing app. Expected: matches.
- [ ] **Step 4: Open the pull request** for Tasks 1–9. Expected: `check` and `sonar` pass; Snyk, Socket and Sonar comment; Kodiak merges after green.
- [ ] **Step 5: Check the release flow once.** Merge a trivial pull request that carries a changeset for a placeholder package (or wait for plan 1a), and see that `mheob-helper[bot]` opens "chore(release): version packages" and that it needs a code owner's approval. If there is no versioned package yet, record this check as pending in the README of plan 1a.

## Effects on plan 1a

When this plan is done, plan 1a changes as follows (edit it after review of this plan):
- Task 1 uses the existing pnpm workspace and Vite+ instead of npm, ESLint and Prettier; it adds `apps/*` packages with `"catalog:"` dependencies and the `fixed` group to `.changeset/config.json`.
- Task 3's Stylelint guard stays; Stylelint joins the catalog and `vp staged` runs it for CSS.
- Task 4 adds angular-eslint for templates as decided in Task 3 of this plan.
- Task 9 shrinks to the deploy and Storybook workflows; Dependabot is dropped (Renovate), CI jobs `test`, `build` and `e2e` join the existing `ci.yml`, and the required checks of the ruleset grow accordingly.
- The `ci` npm script of plan 1a becomes `pnpm run ci` (the root `ci` script from plan 0, extended by plan 1a): root scripts that call `vp` and the workspace scripts.
- R20: plan 1a's `pnpm dlx actionlint` becomes `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12`.
- CI's `vp test run` step in the `check` job moves into plan 1a's `test` job.
- `version-packages` must format every versioned `package.json`.
- Re-check with a deliberate type error that `vp check` still type-checks the app sources now that the root `tsconfig.json` exists (R18).

## Decided open questions

- Commit and pull request skills: Alex writes them as global skills, so they are not copied into this repository.
- Node version: 26. Task 3 checks it against Angular's range and asks Alex before changing it.
- The WEG street address and the neighborhood name are removed from the repository docs; the app's `WEG_IDENTITY` constant (plan 1a, Task 7) holds example values until Alex decides where the real ones live.
