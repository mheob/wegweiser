# Guided Tour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A guided tour on the real interface replaces the welcome dialog: it highlights one element after another, explains each in a sentence, works by keyboard and screen reader, and fails a test when an anchor element disappears. It is shown once to everyone, and can be opened again from the help overview.

**Architecture:** The tour is a typed registry of steps in `packages/shared/src/help/tour.ts` (id, route, anchor name, permission, the roles it comes first for, guide) with message keys in a new `tour` namespace, in the same style as the welcome dialog's registry, which it replaces. Elements carry a `data-tour="<anchor>"` attribute. A root `Tour` service (the successor of `Introduction`) decides when the tour runs, resolves each step's anchor in the page, navigates to a step's route, skips a step whose anchor is missing or not visible, and records the version on the server through the existing route. A `TourPopover` component renders the current step as a non-modal `role="dialog"` in the top layer (native `popover="manual"`), styled with the `wg-popover` classes of #124 and positioned next to the anchor (a bottom sheet on a narrow screen, as `wg-popover` already is). A highlight ring marks the anchor. The component is loaded with `@defer`. No third-party library (spec call 13).

**Tech Stack:** What exists: Angular signals and router, `packages/shared` (zod/mini), Storybook, Playwright. No new dependency, no API schema change except the version constant.

**Spec:** `docs/superpowers/specs/2026-12-19-help-area-design.md` (part 6, and part 5 for controls and recording). Issue: #127, epic #121. Builds on the help area (#122), the welcome dialog (#126) and the popover styles (#124), all merged. Must be done before #51.

## Decisions (Alex, 2026-12-21; he followed the recommendation each time)

1. **Build the tour now, steps follow the features.** Stages 2 and 3 (tasks, appointment voting) do not exist yet. This plan builds the whole tour with steps for what exists today (navigation, help, settings, and for admins people). The steps for tasks and for appointment voting come with stages 2 and 3, one registry entry each with its anchor test, in the pull request that adds the page. This rule is written into `docs/agents/help.md` (Task 7). #127 stays open until both steps exist, and is done before #51 starts.
2. **The tour changes pages itself.** "Weiter" navigates to the route of the next step; a step may live on another page.
3. **The order depends on the role.** One list of steps; a step can name roles it comes first for (the property management sees tasks and appointment voting first, everyone else sees the navigation and the help first). Today no step has a `firstFor`, so the order is the registry order; the mechanism and its tests exist from the start.
4. **Look.** A ring around the element plus a lightly dimmed page. The page behind is not locked: it stays operable and readable by screen reader (no `inert`, no `aria-modal`).

## Global Constraints

- **Binding docs:** `docs/agents/ui.md`, `i18n.md`, `testing.md`, `security.md`, `help.md`. German is the source, du for everyone, no "Sie", tokens and `wg-*` classes only, 44 px targets, keyboard, visible focus, light and dark, large text, narrow screens, reduced motion.
- **Accessibility (from the issue):** every step works by keyboard and screen reader; focus moves with the step; Escape ends the tour; no step depends on color or hover alone (the ring is an outline of two contrasting lines, not a tint); large text and dark mode work.
- **Controls and recording as in part 5:** "Weiter" (primary; "Fertig" on the last step), "Zurück", "Überspringen", "Schritt x von y". "Fertig", "Überspringen" and Escape all record the current version. Reopening from the help overview records nothing.
- **Version:** `INTRODUCTION_VERSION` goes from `1` to `2`, so everyone sees the tour once, including people who saw the dialog. No migration (the column is a number). The route already accepts only the current version.
- **A missing step is skipped, not broken:** the anchor is absent, or present but not visible (`display: none`, zero size), for example the sidebar on a phone. Progress counts the steps still in play.
- **Never on the sign-in, invitation, setup or signed-out help pages**, only inside the shell, as the dialog was.
- **Bundle:** the tour component is deferred; measure the build before and after and stop and ask Alex if the initial bundle grows by more than 2 kB (the dialog is removed, so it should shrink).
- **Invented data only**; Conventional Commits through the `commit-and-pr` skill; a changeset (minor, api and web); test imports from `vite-plus/test`; `pnpm run ci` and `vp check --deny-warnings` before the pull request.
- **Out of scope:** the steps for tasks and appointment voting (stages 2 and 3), screenshots in the tour, per-feature mini tours, video.

## Review Focus

1. A step's anchor disappears (layout change, permission, narrow screen) and the tour breaks or silently shows a step pointing at nothing. → Tasks 1, 2, 5.
2. The tour traps focus or loses it after "Fertig", Escape, a navigation or a step whose anchor vanishes mid-tour; the screen reader is not told the step changed. → Tasks 3, 4.
3. The tour comes back after finishing or skipping (recording failed, version mismatch); recording fails and the tour must still end and not claim success. → Task 2.
4. Two anchors for one step (sidebar and tab bar) resolve to the hidden one. → Task 2.
5. The popover covers its own anchor or leaves the viewport on a phone, large text or zoom; the ring is wrong after resize, scroll or a layout shift. → Tasks 3, 4.
6. An existing test or helper that ends on the overview is blocked or confused by the tour overlay (the dialog had the same risk). → Task 6.
7. A permission gap: a step for `users.manage` shown to a person without it. → Task 1.

## File structure

New: `packages/shared/src/help/tour.ts` and `messages/{de,en}/tour.ts`, `apps/web/src/app/tour/{tour,tour-anchors,tour-popover}.ts` with spec, `tour-popover.{html,css}`, `tour-popover.stories.ts`, `e2e/tests/tour.spec.ts`, `.changeset/guided-tour.md`.
Removed: `packages/shared/src/help/introduction.ts`, `messages/{de,en}/welcome.ts`, `apps/web/src/app/introduction/{welcome-dialog.*,introduction.ts}` (the API client and its spec stay and move to `tour/`), `e2e/tests/introduction.spec.ts` (replaced).
Changed: `packages/shared/src/{auth-api,index}.ts` (version constant), the message indexes, `apps/web/src/app/shell/{shell.ts,shell.html}` (anchors, host), `help/help-overview-page.{ts,html}` (reopen), `auth/testing/example-people.ts`, `e2e/support/people.ts`, `docs/agents/{help,ui}.md`.

---

### Task 1: Step registry, ordering and texts

**Files:** create `packages/shared/src/help/tour.ts`, `messages/{de,en}/tour.ts`; modify the message indexes and `index.ts`; test `packages/shared/test/tour.test.ts`.

**Interfaces:**
- `TourStep = { id: TourStepId; anchor: string | null; route: string; permission?: AppPermission; firstFor?: readonly Role[]; guide?: GuideId }`. `anchor: null` is a centered step without an element (the first step, "what WEGweiser is for"). `TOUR_STEP_IDS = ['purpose', 'navigation', 'help', 'settings', 'people'] as const`.
- `TOUR_STEPS: readonly TourStep[]` in order: `purpose` (no anchor, route `''`); `navigation` (anchor `navigation`, route `''`); `help` (anchor `help`, `guide` none); `settings` (anchor `settings`, `guide: 'settings-appearance'`); `people` (anchor `people`, route `personen`, `permission: 'users.manage'`, `guide: 'admin-invite'`).
- `tourSteps(permissions, roles, steps = TOUR_STEPS): readonly TourStep[]` keeps the steps the person may see and puts steps whose `firstFor` contains one of the person's roles first, each group in registry order (stable).
- `tourStepKeys(step): MessageKey[]` returns `tour.step.<id>.title` and `.text`; plus the fixed keys `tour.title`, `tour.progress` (`Schritt {current} von {total}`), `tour.next`, `tour.back`, `tour.skip`, `tour.done`, `tour.guideLink`, `tour.reopen.{heading,text,action}`.

- [ ] **Step 1: Failing tests.** Without permissions the ids are `purpose`, `navigation`, `help`, `settings`; with `users.manage` the list ends with `people`; never fewer than three or more than six steps for any permission set; every `guide` exists in `GUIDES`; every anchor is unique and lowercase kebab; every derived key exists in the German and the English catalog and no `tour.*` key is orphaned; with a test registry where a step has `firstFor: ['property_management']`, a person with that role gets it first and everyone else does not, and the relative order inside each group is unchanged; `tour.progress` formats "Schritt 2 von 4". Run `vp test run packages/shared/test/tour.test.ts`; expect failures.
- [ ] **Step 2: Implement** the registry, the helper and the German texts (one sentence per step, du, what the person sees and does, with the words of the buttons), then English. Keep the dialog's wording where it still fits.
- [ ] **Step 3:** run the shared tests; expect pass.
- [ ] **Step 4: Commit** `feat(shared): add the guided tour steps and texts`.

### Task 2: Tour service and anchors in the shell

**Files:** create `apps/web/src/app/tour/{tour,tour-anchors}.ts` and specs; move `introduction-api.ts` (+spec) into `tour/`; modify `shell.html`, `shell.ts`, `packages/shared` (version `2`); delete the old `Introduction` service once the shell uses `Tour`.

**Interfaces:**
- `findAnchor(anchor: string, root: ParentNode = document): HTMLElement | null` returns the first `[data-tour="<anchor>"]` that is visible (has a layout box and is not `visibility: hidden`), so the sidebar's and the tab bar's elements can share one anchor and the visible one wins.
- `Tour` (root service) exposes signals `visible`, `step` (the current resolved step or null), `progress` (`{ current, total }`), and methods `reopen()`, `next()`, `back()`, `skip()`, `end()`. Showing rules as `Introduction` had them: unseen version and complete setup, or reopened; a repeat showing records nothing; a failed recording still ends the tour for this visit and never claims success.
- Stepping: `next()` moves to the following step; if its `route` differs from the current URL it navigates, then waits for the anchor (animation frame polling, 3 s) and, when it never shows, drops the step and continues in the same direction. A step with `anchor: null` is always shown, centered. The dropped step is removed from `total` and recorded in a `skipped` set, so "Zurück" does not land on it.
- Anchors in `shell.html`: `data-tour="navigation"` on the sidebar `nav` and on the tab bar `nav`; `data-tour="help"` on the help link; `data-tour="settings"` on the profile link; `data-tour="people"` on the people item in the sidebar and in the tab bar (the item the nav loop renders gets `[attr.data-tour]="item.path === 'personen' ? 'people' : null"`, in the same place for both bars).

- [ ] **Step 1: Failing tests** (`tour.spec.ts`, `tour-anchors.spec.ts`): `findAnchor` skips a `display: none` element and returns the visible twin; null when none; the tour is visible for an unseen version and not for a seen one or an incomplete setup; `end()` after the first showing records version 2 and refreshes the session; after a repeat showing nothing is recorded; a failing recording ends the tour and it does not come back in this visit; `next()` skips a step whose anchor is absent and `total` shrinks; `next()` from the last step ends the tour; `back()` skips dropped steps; a step with a route navigates and resolves the anchor after it renders (use a fake router and a timer); a missing anchor after the 3 s wait is skipped and does not loop.
- [ ] **Step 2: Implement** the service, the anchors and the version bump (`INTRODUCTION_VERSION = 2`, update the shared test and API test constants that name the number, not only the symbol).
- [ ] **Step 3:** run `vp test run` for the web, shared and API tests; expect pass.
- [ ] **Step 4: Commit** `feat(web): add the guided tour service and anchors`.

### Task 3: Popover and ring

**Files:** create `apps/web/src/app/tour/tour-popover.{ts,html,css}`, `tour-popover.stories.ts`, `tour-popover.spec.ts`; modify `shell.html` (host with `@defer (when tour.visible())`).

**Interfaces:** `TourPopover` reads `Tour`. It renders, in the top layer (`popover="manual"`, shown with `showPopover()`): a `role="dialog"` with `aria-labelledby` (the title) and `aria-describedby` (the sentence), the progress "Schritt x von y" in a polite live region, a guide link when the step has `guide`, and the buttons "Zurück" (hidden on the first step), "Überspringen", "Weiter" / "Fertig". Classes `wg-popover`, `wg-btn`; the placement code is small and local: prefer below the anchor, flip above when there is no room, clamp to the viewport; under the phone breakpoint the existing bottom-sheet rule of `wg-popover` applies and no placement runs. A ring element (`.tour-ring`, `pointer-events: none`, `position: fixed` over the anchor's box plus 4 px) carries two outlines (inner `--text`, outer `--bg`) and a `box-shadow` dim around it; under `prefers-reduced-motion` nothing animates. Placement and ring follow `scroll`, `resize` and a `ResizeObserver` on the anchor; the anchor is scrolled into view (`block: 'center'`, instant under reduced motion) when a step starts.

- [ ] **Step 1: Failing component tests:** the popover is a dialog named by its title and described by its sentence; "Zurück" is absent on the first step and "Fertig" replaces "Weiter" on the last; Escape ends the tour (`skip` path, records); the ring sits on the anchor's box and moves when the anchor moves; a centered step has no ring; keyboard: Tab stays reachable through the three buttons and the guide link; focus moves to the popover's title (tabindex -1) on every step and returns, after the tour, to the element focused before it started or to `main`.
- [ ] **Step 2: Stories:** each step, light and dark, large text, and a narrow viewport (bottom sheet); a play function steps through with the keyboard and ends with Escape, checking focus. The axe check runs on every story (light and dark).
- [ ] **Step 3: Implement.** Do not use `inert` or `aria-modal`; the page behind stays readable. `aria-current` is not needed; announce the new step by moving focus and updating the live region once.
- [ ] **Step 4:** run the web tests and `vp run storybook:test` (see `docs/agents/testing.md`); expect pass.
- [ ] **Step 5: Commit** `feat(web): add the guided tour popover`.

### Task 4: Replace the welcome dialog, reopen from the help page

**Files:** modify `help-overview-page.{ts,html}` (the button calls `tour.reopen()`, texts `tour.reopen.*`), `shell.ts`/`shell.html` (drop the dialog host); delete the dialog, its service, stories and `welcome` texts and registry; update `docs/agents/help.md` references.

- [ ] **Step 1:** tests first: the help overview shows "Einführung ansehen" (keep the label; the text says "Tour") to members only and it starts the tour on the overview page; the tour does not appear for a signed-out visitor on the public help pages.
- [ ] **Step 2:** remove the dialog and everything that only it used (`WelcomeDialog`, `Introduction`, the `welcome` keys, the dialog stories). `rg "welcome\.|Introduction\b|WelcomeDialog"` finds nothing left but changelog text.
- [ ] **Step 3:** run all unit and component tests; expect pass.
- [ ] **Step 4: Commit** `feat(web): replace the welcome dialog with the guided tour`.

### Task 5: Tests that fail when an anchor disappears

**Files:** create `apps/web/src/app/tour/tour-anchors.spec.ts` (extend) and `apps/web/src/app/tour/tour-registry.spec.ts`.

- [ ] **Step 1: Registry against templates.** Read every `*.html` under `apps/web/src/app` as text and collect the values of `data-tour` (also the bound form `[attr.data-tour]` with a string literal). Fail when a registry anchor appears in no template, and when a template names an anchor the registry does not know. The message names the step and the missing anchor.
- [ ] **Step 2: Rendered anchors.** For each permission set (with and without `users.manage`), render the `Shell` with a stubbed session and, for each step whose `route` is the shell's own page, assert `findAnchor(step.anchor)` exists. Pages other than the shell's chrome render their route and assert the same for their steps (today only `people`).
- [ ] **Step 3: Narrow screen.** Render at a phone width and assert that every step the person may see has a visible anchor (the tab bar), except steps the registry marks as skipped on phones (none today); at desktop width the same.
- [ ] **Step 4:** prove the tests bite: temporarily rename one `data-tour` value in `shell.html`, run both specs, see both fail with the step named, then revert.
- [ ] **Step 5: Commit** `test(web): fail when a tour anchor disappears`.

### Task 6: Playwright flows

**Files:** create `e2e/tests/tour.spec.ts`; delete `e2e/tests/introduction.spec.ts`; modify `e2e/support/people.ts` and `auth/testing/example-people.ts` if helpers set the introduction version.

- [ ] **Step 1:** write the specs, desktop and phone projects: a newly invited person finishes setup and sees the tour once; steps through with Weiter and the keyboard; the ring sits on the highlighted element (bounding boxes overlap); Escape ends it and a reload and a second browser context do not show it again; "Überspringen" ends it the same way; an admin sees the people step, a person without `users.manage` does not and the step count differs; the help overview reopens it without changing what is stored; on the phone the navigation step points at the tab bar.
- [ ] **Step 2:** axe on a tour step in light and dark, normal and large text (use the final-colors reading from `e2e/support`).
- [ ] **Step 3:** make the shared helpers mark the introduction as seen (version 2) for the shared admin and for invited people, so other specs are not blocked by the overlay; run the whole e2e suite.
- [ ] **Step 4: Commit** `test(e2e): cover the guided tour`.

### Task 7: Rule for later stages, docs, changeset, pull request

**Files:** modify `docs/agents/help.md`, `docs/agents/ui.md`; create `.changeset/guided-tour.md`.

- [ ] **Step 1:** in `help.md` replace the welcome-dialog paragraph: the tour shows `TOUR_STEPS`; **a feature that adds a page or a main action people should know about adds its tour step in the same pull request** (registry entry, anchor in the template, `tour.step.<id>.*` texts, the anchor tests pass); stage 2 adds the tasks step and stage 3 the appointment voting step with `firstFor: ['property_management']`; `INTRODUCTION_VERSION` is raised only for a substantially changed tour. `ui.md`: the tour popover and ring next to the other building blocks, with the two-outline rule for the ring.
- [ ] **Step 2:** changeset (minor, api and web): the introduction is a guided tour on the real interface.
- [ ] **Step 3:** comment on #12 and #13 that their pull requests add a tour step (a link to the rule), so the step does not get forgotten before #51.
- [ ] **Step 4:** run `pnpm run ci` and `vp check --deny-warnings`; measure the initial bundle against `main` and report the difference. Fix what fails.
- [ ] **Step 5:** open the pull request through the `commit-and-pr` skill (branch `feat/127-guided-tour`; write "Refs #127", not "Closes", while the tasks and voting steps are missing, so the issue stays open), enable Auto-fix, do not merge by hand.
