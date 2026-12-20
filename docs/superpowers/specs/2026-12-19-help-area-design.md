# Help area: design

Epic #121. This document: #134. Parts: #133 (decision on the format of the help texts), #122 (help area with guides and public sign-in help), #123 (screenshots), #124 (info popover in the design system, Alex), #125 (info-i hint), #126 (welcome dialog), #127 (guided tour).

## Intent

Not everyone who uses WEGweiser is at home with technology. Many future users are older owners, and the board itself is mixed (main design, section 2). The property management will only use the app if it finds it easy; if it does not, the project has failed even if everything works (main design, section 3, anti-goals). Sign-in is the first and hardest hurdle: passkeys, authenticator apps and linked accounts are new to many people, and a person who is locked out cannot ask the app for help.

The help area lets people find answers on their own, at the place where they get stuck, and tells them whom to ask when that is not enough. It grows with the app: every stage that brings a feature brings the help for it.

## Decided by Alex (2026-12-19)

- **Four parts.** A help page with step-by-step guides per topic and a short glossary of WEG terms; contextual help as an info-i icon with a popover next to pages and fields, linking to the matching guide; an introduction on the first sign-in; a clear contact for problems.
- **Help texts live in the repository.** They go through pull requests and tests, are translated like every other text and change together with the feature they explain. There is no editor in the app.
- **The format of the help texts is decided together later** (#133), when the plan of the help area (#122) is written. This design does not fix it; it states what any format must meet (see "Part 0").
- **Sign-in help is public.** The guides for signing in open without a session, because people who cannot get in need them most. Everything else needs a sign-in.
- **Ground now, every stage adds its own.** The help area and the guides for sign-in and settings come now; from then on every stage brings the guides and hints for what it builds.
- **The info popover comes from the design system.** Alex adds it to the design system artifact (#124); the app takes it over through `sync-design`.
- **Introduction in two steps.** First a welcome dialog with a few skippable steps that can be opened again from the help page (#126). Before the property management joins (#51), a guided tour on the real interface replaces it (#127).
- **Whether a person has seen the introduction is stored per person on the server**, so it does not come back on another device.
- **Screenshots are generated automatically and checked in.** Playwright takes them from invented example data, per language.
- **The screenshot check blocks the merge, and the images are renewed with one click.** When images are out of date, a workflow started by hand makes them again and commits them to the pull request's branch, so the change stays visible in the pull request.
- **The contact is `WEG_CONTACT_EMAIL`**, the existing contact address from the environment (#44), the same before and after sign-in. In production it is already a role address of the board, not a person's own address.

## Goals

- From every signed-in page, a person reaches the help overview with one click or tap, on a wide and on a narrow screen.
- A person who cannot sign in finds the sign-in guides and the contact address from the sign-in, invitation and setup pages, without a session.
- Fields and pages where people tend to get stuck explain themselves through an info-i hint, without leaving the page.
- A new person gets a short welcome once, can skip it, and can see it again at any time.
- Help never lags behind the app: a feature that people see does not ship without its guide, and a guide's screenshots show the current interface.

## Non-goals

- No editor and no help texts in the database.
- No search inside the help area in this epic. The first guides fit on one overview grouped by topic; search comes when the number of guides calls for it (author's call).
- No contact form, chat or ticket system. The contact is a mail link; a form would need mail sending, spam protection and storage of messages (author's call).
- No videos (hosting and maintenance cost, captions in every language).
- No guides for features that do not exist yet, and no placeholder guides.
- No change to which languages are offered. Help follows `OFFERED_LOCALES` like every text.

## Anti-goals

- A guide that describes something the app no longer does. Wrong help is worse than none.
- A public page that shows internal content, personal data or anything beyond general sign-in instructions and the contact address.
- A link from a hint, the introduction or another guide to a guide that does not exist.
- An introduction that blocks work, cannot be skipped, or comes back after it was finished or skipped.
- A hint that opens on hover alone, hides content from the keyboard or traps focus.
- Jargon. Help texts follow the tone rules: clear, factual, du, no technical terms without an explanation.
- A help text that asks people to pass on their password, a code from their authenticator app or a link they received to anyone, the contact included.

## Constraints

- `docs/agents/ui.md`, `docs/agents/i18n.md`, `docs/agents/testing.md` and `docs/agents/security.md` stay binding: every visible text comes from the catalog with German as source, tokens and `wg-*` classes only, at least 44 px targets, everything by keyboard, visible focus, contrast in light and dark, normal and large text, narrow screens.
- The Content Security Policy allows no inline scripts and no string sinks for markup (`innerHTML` and the like) beyond what Trusted Types permit. Help content is rendered through Angular templates, never as an HTML string.
- Deny by default: a route that answers without a session needs `@Public()` with a one-line comment that says why (`docs/agents/security.md`).
- The repository is public: guides, screenshots, fixtures and stories use invented example data only.
- Budget and maintenance: no external help service, no hosted videos, no third-party host in the CSP.
- Guides, hints and the introduction fit the app frame of #114 (sidebar, top bar, page head, tab bar below 960 px).

## Approaches

**Cut of the work.** Considered: (a) one epic with seven parts, each with its own issue, plan and pull request; (b) one pull request for the whole help area. (a) is chosen and already set up in #121: the parts have different owners (#124 is Alex's), different timing (#127 waits for stage 3) and different reviewer focus.

**Where help opens for signed-in people.** Considered: (a) pages of their own in the app frame, `/hilfe` and one page per guide (chosen); (b) a side panel that opens next to the current page; (c) a separate help site. (b) keeps the page in view but needs a new frame component the design system does not have and is cramped on a phone. (c) is a second deployment and breaks the one-app setup. (a) uses what the frame already has (page head, cards, lists) and works the same on every screen (author's call).

**Public sign-in help.** Considered: (a) the same addresses for everyone: `/hilfe/<guide>` opens inside the frame for a signed-in person and in a plain signed-out layout for everyone else, which shows only guides marked public (chosen); (b) separate public addresses such as `/anmeldehilfe/<guide>`; (c) static HTML pages outside the app. (a) means a link to a sign-in guide works for everyone, in a mail, on a page or passed on by a board member. A signed-out visitor who opens a guide that is not public goes to the sign-in page and back to the guide after signing in (author's call).

**Contact before sign-in.** `GET /api/identity` (address and contact address) answers only with a session today, and the shell's route comment says no route outside the frame may load it. Considered: (a) a new public route that returns the contact address only (chosen); (b) making `/api/identity` public, which would also publish the WEG's address, not needed for help; (c) building the address into the web app at build time, which would tie the Docker image to one deployment. (a) keeps everything else behind the sign-in (author's call). The address becomes visible to anyone who opens the sign-in help; that is fine because it is a role address (Alex). #122 adds to the variable's row in `docs/operations.md`, which today says it is shown in the footer, that it is public and must stay a role address.

**Remembering the introduction.** Per person on the server (Alex). Considered: (a) a flag "seen"; (b) a timestamp; (c) the version of the introduction the person finished or skipped (chosen). (c) lets the guided tour (#127) be shown once to people who saw only the welcome dialog, and lets a later, substantially changed introduction be shown again, without a second column (author's call).

**Screenshots.** Generated by Playwright and checked in (Alex). An update of Chromium, Angular or the design files can move pixels, and the weekly Renovate pull request merges on its own once its checks are green. Considered: (a) a blocking check, and a workflow started by hand that renews the images and commits them to the pull request's branch (chosen by Alex); (b) a blocking check, and Alex renews the images on his machine and pushes them; (c) a check that only reports. (b) is weekly hand work whenever pixels move; (c) lets outdated images reach `main`. (a) costs one click per affected pull request and keeps the image change visible for review. To keep the pixels stable, the images are made only inside the pinned Playwright container image, locally and in CI, with fixed viewport, clock, fonts and data (author's call).

**Guided tour.** Considered: (a) build it on the info popover of #124 and the app's own dialog code (chosen); (b) a third-party tour library. (b) brings a dependency whose accessibility, CSP compatibility and bundle size would have to be proven, and its own look outside the design system. A library stays possible if the plan of #127 shows one that meets those rules (author's call).

## Part 0: format of the help texts (#133, decided)

Alex decided on 2026-12-20: message keys in a `help` namespace of the catalog, plus a typed registry in `packages/shared` for the structure (id, topic, public, permission, steps, links). The plan of #122 builds it. The format meets these rules, which this design fixes:

- German is the source. Every offered language either has every guide or shows the German guide with a visible note; a guide never appears half translated. CI catches a missing translation.
- Every guide has a stable id that does not depend on the language. Hints, the introduction and other guides link to that id; a test fails on a link to an id that does not exist.
- Every guide declares its topic, whether it is public, and the app permission it needs, if any. Every glossary entry declares whether it is public.
- A public guide, and a hint on a signed-out page, links only to public guides and public glossary entries; a test fails otherwise.
- A guide is a title, one lead sentence, numbered steps, and per step at most one screenshot with an alt text. Links to other guides and to the glossary are possible. No raw HTML and nothing rendered as an HTML string (CSP).
- The catalog guard and the literal-text guard (`docs/agents/testing.md`) keep working: no German outside the catalog or the help sources, no "Sie".
- German guides in the initial bundle would grow it like other texts (`docs/agents/i18n.md`, "Bundle"); guides load with the help pages, not with the app start.

## Part 1: help area (#122)

**Entry points.**

- Top bar: a link "Hilfe" with the `question` icon, before the avatar. From 960 px the icon carries the word next to it; below, the icon alone with the word as its accessible name. It stays visible on narrow screens, where the theme button hides (author's call).
- Sign-in, invitation and setup pages: a link "Hilfe zur Anmeldung" below the form, to the signed-out help overview. The invitation page removes its token from the address, so going to the help and back must not lose the invitation; the plan decides how (for example by keeping the token in memory for the visit).
- The tab bar and the sidebar groups stay as they are.

**Addresses.** `/hilfe` is the overview, `/hilfe/<guide>` a guide, `/hilfe/begriffe` the glossary. The exact path of each guide follows from its id; the plan names them. Signed in, these routes sit inside the shell; signed out, the same paths match a plain layout like the sign-in page, which shows only public guides, public glossary entries and the contact. A signed-in person whose setup is not complete sees the signed-out view, because the shell is not open to them yet and `/api/identity` refuses them.

**Overview.** Page head with overline "Hilfe", title and one lead sentence. Guides grouped by topic as cards with lists. The overview shows only guides the person may use: a guide that needs a permission (for example inviting people, `users.manage`) appears only for people who hold it. Below the topics: the glossary, "Einführung ansehen" (from #126, once it exists) and the contact block. Signed out: only the sign-in topic, the glossary with its public entries and the contact block.

**Guide page.** Page head (overline "Hilfe", the guide's title, its lead). Numbered steps as an ordered list; a step may carry one screenshot. Below: related guides and the contact block. A guide that needs a permission the person lacks behaves like the page it explains: the same guard (author's call).

**First guides.**

- Signing in (public): sign in with a passkey; set up an authenticator app and sign in with a code; sign in with Google or Microsoft (only for the providers the app offers, as the auth options report them); what to do when you cannot get in (lost device, expired link, deactivated access: ask the contact for a new link).
- Settings: theme and text size; language; passkeys and a second way to sign in (security page).
- For admins: invite a person; reset a person's access. Until stage 1c sends mail, the admin passes the link on themselves, as the people page says today. The guides say to give it only to the person it is for, through a channel only that person reads, and that it works once and expires after 7 days (author's call). When stage 1c mails the links, it updates these guides in the same pull request.

**Glossary.** Short entries for the WEG terms the app uses, first those that already appear: Beirat, Hausverwaltung (HV), WEG, Passkey, Authenticator-App. Entries for signing in (Passkey, Authenticator-App) are public, so public guides and the hints on the sign-in and setup pages can link to them. Later stages add theirs (TOP, ETV, Beschluss, Rücklage, Sonderumlage …). A guide or hint can link to an entry.

**Contact block.** "Kontakt bei Problemen": a mail link to the contact address, one sentence on what helps the recipient (which page, what you tried) and the warning never to pass on a password, a code from the authenticator app or a link one received, not even to the contact. Signed in it uses the address from `GET /api/identity`; signed out it uses a new public route that returns only the contact address (`@Public()`, with its comment, its schema in `packages/shared`, `Cache-Control: no-store` like every API answer, and tests). If the address cannot be loaded, the block says to ask the board in person, so the page never shows an empty link.

**Rule for later stages.** A new file `docs/agents/help.md`, with a one-line pointer in `AGENTS.md` ("read when you add or change a feature people see"), says: every feature people see brings its guide, its glossary terms and, where needed, an info-i hint; guide screenshots are regenerated in the same pull request; only sign-in guides and sign-in glossary entries may be public; tone and the warning about passwords, codes and links as above (author's call: its own file, because `AGENTS.md` stays small and the rule is not a UI rule alone). The pull request also adds a line "Help: guides, glossary terms and info-i hints for this stage" to the open stage epics #11 to #16.

**Tests.** Unit tests for the guide registry (every link target exists, public guides are in the sign-in topic, public guides and signed-out hints link only to public targets, every guide has a topic, every referenced screenshot exists once #123 is done). Stories for the overview, a guide, the glossary and the contact block, signed in and out, light and dark, German and English, wide and narrow. API tests for the public contact route (answers without a session, refuses writes, returns only the address). Playwright: the help link from the top bar on desktop and phone, a public guide from the sign-in page without a session, a non-public guide signed out leads to the sign-in page, axe in light and dark.

## Part 2: screenshots (#123)

- A Playwright run, separate from the normal end-to-end run, opens every screen a guide step names, against the Docker stack with seeded invented data, and saves one image per step and language. Light theme, normal text size, fixed viewport (desktop width; a narrow viewport where a step is about the phone), animations off, a fixed clock.
- It runs only inside the pinned Playwright container image, locally through one command and in CI, so fonts and rendering do not depend on the machine.
- The images are checked into the web app's static files, per language, in a compressed format with width and height set, and load lazily on the guide that shows them, outside the initial bundle.
- A CI job regenerates them and fails when an image differs from the checked-in one beyond a small threshold. It is a required check, so a pull request with outdated images does not merge (Alex). Its failure message names the workflow that renews them and the local command.
- The renewal workflow is started by hand (`workflow_dispatch`) for one pull request's branch in this repository. It makes the images in the same container, commits only the image files to that branch with the token of the GitHub App mheob-helper, and has minimal `permissions`; it never uses `pull_request_target` and never runs for branches from forks. After it ran on a Renovate branch, Renovate no longer rebases that branch, which is fine for a pull request about to merge.
- Every image has an alt text from the help texts that says what the screen shows; the step text alone must be enough to follow the step.
- The public sign-in guides show only signed-out screens and the setup steps with invented names.

## Part 3: info popover in the design system (#124, Alex)

Alex adds to the design system artifact: an icon button with the existing `info` icon (at least 44 px, visible focus) and a popover with one to three sentences, an optional link "Mehr in der Hilfe" and a close control, in light and dark, normal and large text, placed next to a field label and next to a page title, also on a narrow screen. A usage note covers the markup: a button with `aria-expanded` and `aria-controls`; opens on click, tap, Enter or Space, never on hover alone; closes on Escape and on a click outside; focus returns to the button. `sync-design` brings it into the app without hand edits to `bundle.css`.

## Part 4: info-i hint (#125)

- An Angular component on the classes of #124 with three inputs: the text, the accessible name of the button (the question it answers, for example "Was ist ein Passkey?") and an optional guide id that becomes the link "Mehr in der Hilfe".
- Behavior as in the usage note of #124. The native popover attribute is preferred, because it brings light dismiss, Escape and the top layer without code; positioning follows #124.
- Hints are used sparingly: at most one per form section or page head, for a term or a consequence a non-technical person would not know, never instead of a clear label (author's call, written into `docs/agents/help.md`).
- First uses: the sign-in page (passkey, authenticator code), the setup page (what a passkey is, why a second way to sign in helps), the security page (second way to sign in, linked accounts) and, for admins, the people page (what an invitation link is, what a reset does).
- Tests: stories with the play function opening, closing with Escape and checking focus return, in light and dark; component tests; one Playwright check on the setup page.
- `docs/agents/ui.md` lists the component next to the other building blocks.

## Part 5: welcome dialog (#126)

- **Server.** The person gets the version of the introduction they last finished or skipped, empty at first (a new column on the user, with a migration). `GET /api/me` returns it. A new route lets the signed-in person record the current version for themselves; it accepts only the current version (schema in `packages/shared`), needs a complete setup like every route, and has tests for no session and wrong origin. The current version is a constant in `packages/shared`, first `1`.
- **When.** The shell shows the dialog when the stored version is lower than the current one: in practice once, on the first page after the setup is complete. It never shows on the sign-in, invitation or setup pages.
- **Steps** (three to five, each a sentence and an image from #123, or an icon tile from the design system until #123 is done): what WEGweiser is for; the navigation (sidebar or tab bar); help and contact (the top bar link); text size, theme and language. Admins get one more step: inviting people.
- **Controls.** "Weiter" as the one primary button ("Fertig" on the last step), "Zurück" and "Überspringen" as secondary buttons. Progress reads "Schritt x von y". "Fertig", "Überspringen" and Escape all record the current version, so the dialog does not come back.
- **Reopen.** "Einführung ansehen" on the help overview opens the dialog again without changing what is stored.
- **Accessibility.** `wg-dialog` as a modal dialog: focus moves into it and stays there, Escape closes, focus returns to the main content.
- **Tests.** Stories per step, light and dark, admin and non-admin; component tests for the step logic; API tests for the route; Playwright: a newly invited person sees the dialog once after setup, skips it, and does not see it again after a reload or in a second browser context.

## Part 6: guided tour (#127)

- Done before the property management is invited (#51 waits for it), after the features of stage 3 exist: the tour shows tasks and appointment voting first (main design, section 12, item 6).
- The tour replaces the welcome dialog. It raises the introduction version, so everyone sees it once, skippable, including people who saw the dialog (author's call).
- Each step names an element on the page by a stable marker attribute and explains it in one sentence in a popover of #124 placed next to it; the element is highlighted and scrolled into view. A step whose element is not there (narrow screen, missing permission) is skipped.
- Controls and recording as in part 5: "Weiter", "Zurück", "Überspringen", "Schritt x von y"; Escape ends the tour and records it. Focus moves to each step's popover; the page behind stays readable by screen reader. It can be opened again from the help overview.
- Tests that fail when a step's element disappears from the page it belongs to, so a layout change cannot break the tour without notice. Stories and Playwright on desktop and phone, axe in light and dark.

## Order

1. This design (#134), reviewed by Alex.
2. In parallel: Alex adds the popover to the artifact (#124, due 2027-01-15); Alex and the builder decide the format (#133, due 2027-01-06).
3. Help area (#122), after the frame (#114) is merged and #133 is decided.
4. Welcome dialog (#126) and screenshots (#123), after #122, in either order. Without #123 the dialog starts with icon tiles and gets screenshots when #123 lands.
5. Info-i hint (#125), after #122 and #124.
6. From stage 1c on, every stage adds its guides, terms and hints.
7. Guided tour (#127), after stage 3 and before #51.

## Calls made by the author

Alex checks these while reading.

1. Help opens as pages in the app frame, not in a side panel or a separate site.
2. The same help addresses work signed in (inside the frame) and signed out (plain layout, public guides only).
3. The help link sits in the top bar with the `question` icon, with the word "Hilfe" from 960 px; the tab bar does not change.
4. A new public API route returns only the contact address; the WEG address stays behind the sign-in.
5. The introduction is remembered as a version number, so the tour can be shown once to everyone who saw only the dialog.
6. The guided tour is shown once to everyone, skippable, not only to new people.
7. No search, no contact form and no videos in this epic.
8. Screenshots are made only inside the pinned Playwright container image and compared in CI against the checked-in ones.
9. The rule for later stages lives in a new `docs/agents/help.md`.
10. Info-i hints are used sparingly: at most one per form section or page head.
11. Glossary entries carry their own public flag; the entries for signing in are public.
12. Until stage 1c sends mail, the admin guides tell admins to give an invitation or reset link only to the person it is for, through a channel only that person reads; stage 1c updates them.
13. The guided tour is built on the info popover, not on a third-party library, unless the plan of #127 finds one that meets the accessibility, CSP and bundle rules.

## Left to the builder

- The paths of the guides and the name of the public contact route.
- The structure of the guide registry and the component names, within the rules of part 0 and the format decided in #133.
- The image format, the size limit per image and the comparison threshold of the screenshot check.
- The name of the user column and the shape of the route that records the introduction.
- How the popover is positioned, following the usage note of #124.
- The exact wording of every help text, following the tone rules.
- The first glossary entries beyond the five named above.
