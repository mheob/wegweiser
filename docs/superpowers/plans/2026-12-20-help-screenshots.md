# Help Screenshots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One command takes the screenshots of the help guides from the running app with invented example data and checks them in; CI fails when a checked-in image no longer matches its screen; a workflow started by hand renews the images on a pull request's branch.

**Architecture:** A Playwright project `screenshots` in `e2e/` runs against the same Docker Compose stack as the other end-to-end tests, signs in as the setup admin and walks a typed list of shots (`e2e/screenshots/shots.ts`: guide id, step index, language, viewport, route, preparation). Each shot is written to `apps/web/public/help/<language>/<guide>-<step>.webp` (or compared with it). The registry's `GuideStep.screenshot` names the file; the guide page loads it lazily. A registry test ties every `screenshot` to a shot and a file and every alt text to a key.

**Tech Stack:** What exists: Playwright (`e2e/`), the Docker stack of `compose.yaml`, the registry of #122. No new runtime dependency. Image comparison uses Playwright's own `toHaveScreenshot`.

**Spec:** `docs/superpowers/specs/2026-12-19-help-area-design.md` ("Screenshots"). Issue: #123, epic #121.

## Global Constraints

- **Binding docs:** `docs/agents/testing.md`, `security.md`, `help.md`, `tooling.md`. Invented example data only; the repository is public.
- **Stable pixels:** images are made only in the pinned Playwright container image (`mcr.microsoft.com/playwright:vX-noble`, version of `@playwright/test`, digest-pinned like the other images), locally and in CI. Fixed viewport (1280 × 800 desktop, 375 × 812 phone), light theme, normal text size, `de-DE` and `en`, frozen clock, animations off, caret hidden, fonts from the app.
- **Nothing private in an image:** the shots use the setup admin with an invented name and address, and the throwaway stack only. Invitation links, authenticator secrets and recovery codes are masked before the shot (Playwright `mask`), never shown.
- **Bundle:** images are static files under `public/help/`, loaded by the `img` of the guide that shows it (`loading="lazy"`, width and height set). They stay out of the initial bundle (#108).
- **Workflow safety:** minimal `permissions`, no `pull_request_target`, only branches of this repository, the `mheob-helper` app token as in `release.yml`.
- **Out of scope:** the guided tour (#127), screenshots for features that have no guide, video.

## Review Focus

1. A shot shows real data, a link or a secret. → Task 1 (masks, invented seed), Task 4 (review the images themselves in the pull request).
2. Pixels differ between a laptop and CI, so the check is flaky. → Task 2 (container only, threshold).
3. The workflow can write to a branch it should not, or runs code of a fork. → Task 3.
4. A guide step names an image that does not exist, or an image no guide uses stays behind. → Task 1 (registry test).

---

### Task 1: Shot list and registry link

**Files:** create `e2e/screenshots/shots.ts`; modify `packages/shared/src/help/registry.ts`, `keys.ts` (`stepAltKey` exists), the message files for the alt texts; test `packages/shared/test/help-registry.test.ts`.

- [ ] Test first: every step with a `screenshot` has an alt key in German and English; every `screenshot` file name is `<guide>-<step>.webp`; the shot list (imported from `e2e/screenshots/shots.ts` data only, no Playwright import) names exactly the steps that carry a `screenshot`.
- [ ] `shots.ts`: `Shot { guide, step, route, viewport: 'desktop' | 'phone', prepare?, mask? }`, one entry per step that shows a screen (not every step needs one; a step about a mail or an authenticator app has none).
- [ ] Set `screenshot` on those steps of the sign-in (passkey, authenticator), settings (appearance, language, security) and admin (invite, reset) guides; add the `.stepN.alt` keys in German, then English.
- [ ] The guide page's `img` gets `loading="lazy"`, `width`, `height` and the path `/help/<language>/<file>`.

### Task 2: Generator and check

**Files:** create `e2e/screenshots/screenshots.spec.ts`, `e2e/screenshots/prepare.ts`; modify `e2e/playwright.config.ts`, `e2e/package.json`, `compose.yaml` only if the container image needs a port, `docs/agents/testing.md`.

- [ ] Project `screenshots` (depends on `setup`, own `testDir`, excluded from `desktop` and `phone`): one test per shot and language; `expect(page).toHaveScreenshot(path, { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.002, mask })`. The snapshot path template points into `apps/web/public/help/`. Default mode compares (the CI check); `--update-snapshots` writes.
- [ ] `prepare.ts`: open the route, set the language and theme through the settings API, wait for fonts and network idle, freeze the clock with `page.clock`.
- [ ] Script `pnpm --filter @wegweiser/e2e run screenshots` (compare) and `screenshots:update` (renew). Both run Playwright inside the pinned container: `docker run --rm --network host -v … mcr.microsoft.com/playwright:…` with the Compose stack started by the script; document this in `docs/agents/testing.md`.
- [ ] Encode to WebP through Playwright's PNG output plus `sharp` only if the size is above the budget; otherwise keep PNG. The plan decides by measuring the first images (budget: 60 kB each, 1 MB in total).

### Task 3: CI check and renew workflow

**Files:** modify `.github/workflows/ci.yml`; create `.github/workflows/renew-screenshots.yml`; docs in `docs/operations.md`.

- [ ] A CI job `screenshots` after `e2e`, in the pinned container image, runs the compare command; its failure message says to start the workflow "Renew screenshots" with the branch. It is a required check on `main`.
- [ ] `renew-screenshots.yml`: `workflow_dispatch` with the input `branch`; refuses `main` and branches of forks; `permissions: contents: read`; creates the `mheob-helper` token limited to `contents: write`, checks the branch out, runs `screenshots:update`, commits `chore(help): renew screenshots` as the app and pushes to the branch. The result triggers CI again because the app token is used.
- [ ] Alex sets up the required check in the `main` ruleset (owner step; listed in `docs/operations.md`).

### Task 4: First images, docs and changeset

- [ ] Run `screenshots:update`, review every image by eye (no real data, no secrets), commit them.
- [ ] `docs/agents/help.md`: the screenshot rule now says how to add a shot and to renew images in the same pull request.
- [ ] Changeset (patch, `web`), `pnpm run ci`, pull request `Part of #121` / `Closes #123`.

## Open points for Alex

1. **Where the generator runs.** The plan uses the full Docker stack, because the settings and admin screens need a signed-in session and real data. Alternative: take the shots from Storybook with mocked data; faster and no Docker, but it shows components, not the real app, and drifts from it.
2. **Image format and threshold.** The plan starts with PNG or WebP by measured size and a pixel ratio of 0.2 %; we tune both on the first CI runs.
3. **Required check name** for the ruleset: `screenshots`.
