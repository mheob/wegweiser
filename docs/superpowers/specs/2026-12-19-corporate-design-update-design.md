# Corporate design update of 2026-12-19: design

Epic #111. Parts: #112 (design files and rules), #113 (du for everyone), #114 (dashboard frame).

## Intent

Alex and the board revised the corporate design in the design system artifact (https://claude.ai/artifact/KcwzrdPQhbBCYGKfdABPyu, state 2026-12-19). The repository still follows the state of 2026-12-16: the copied design files, the UI rules, the form of address in the texts and the app frame. This update brings the app and its rules to the new state, so that stage 1c and stage 2 build on the new frame and the new tone instead of reworking them later.

## What changed in the corporate design

- **Dashboard layout.** Every page sits in the app frame `wg-app`: a sidebar with groups (Beirat: Übersicht, Aufgaben, Pläne · Austausch: Nachrichten, Dokumente · Verwaltung: Freigaben), collapsible to icons, with a user card and sign-out; a sticky top bar (search, the one primary action "Aufgabe anlegen", large text, light/dark, notifications, profile); a page head (overline, title, one sentence of greeting or summary, at most two secondary actions). Below 960 px a tab bar replaces the sidebar. The old classes `wg-shell` and `wg-nav` still work but are replaced.
- **New building blocks.** Key figures (`wg-stat` with icon tile `wg-tile`, no sparklines), goal progress (`wg-meter`), activity feed (`wg-feed`), avatar (`wg-avatar`), dashboard card head with "Alle ansehen" (`wg-card__heading`, `wg-card__more`), the 12-column grid `wg-dash`, the visually hidden helper `wg-sr`.
- **Tables.** In the app they are quiet: small uppercase head in `text-muted`, hairlines, avatars, chips. The template look (red head, label column on `surface`, full grid, square corners) is only for documents and exports: `wg-table--doc`.
- **Cards** use `radius-l` (was `radius-m`); `radius-m` is for boxes, banners and icon tiles.
- **Tokens.** New `topbar-h` (64 px) and `sidebar-w-collapsed` (88 px). No color changed.
- **Icons.** New `bell` and `log-out` (37 in the set). Fonts and logos are unchanged.
- **Tone** (decided 2026-12-13). Everyone says "du": Beirat, HV, owners and guests. One person is "du", several people are "ihr" (notices, circulars), the closing is "Euer Verwaltungsbeirat". There is one version of every text; texts differ only where a role sees or does something else.
- **Word and PDF templates** use the muted gray and the new logo (decided 2026-12-13 for Word; Alex confirmed on 2026-12-19 that PDF is included). This closes the second open decision of the main design, section 9 (#53).
- Light stays the default; dark is a choice of the person.

## Goals

- The app carries the design files of 2026-12-19, and `docs/agents/ui.md` states the new rules.
- No German text in the app or in a mail says "Sie"; the role-based form of address is gone from code, contract and docs.
- Every page that sits in the shell today sits in the new app frame. The sign-in, invitation and setup pages and the not-found page stay outside, as today.
- On a narrow screen the tab bar sits at the bottom edge of the screen on every page (#91).

## Non-goals

- No dashboard content on the overview (key figures, approvals table, next meeting, annual plan, activity). There is no data for it yet; the blocks arrive with the stages that bring the data.
- No search, no "Aufgabe anlegen" and no notifications button in the top bar yet. They come with their features (stage 2, stage 1c).
- No profile page of its own; the avatar leads to the settings.
- No change to the direction of approvals or the number of responses (#52 stays open).
- No new language; English stays the test language.

## Anti-goals

- Controls or navigation entries that do nothing (dead buttons, empty groups, links to pages that do not exist).
- Hand edits to `bundle.css` or `tokens.css`, or hex and px values in the app's own CSS.
- A German text that still has a "Sie" form, or a role-based address that comes back through a side door (for example a mail template with its own greeting logic).

## Constraints

- `docs/agents/ui.md` (tokens only, `wg-*` classes first, logo rules, accessibility), `docs/agents/i18n.md` (every visible text is a message key, German source), `docs/agents/testing.md` (all layers, Storybook in light and dark with the accessibility check) and `docs/agents/security.md` stay binding.
- `apps/web/src/design/tokens.css` and `bundle.css` are copies. They change only through `node tools/src/sync-design.ts`, which reads the git-ignored `design/` folder.
- One primary button per view. Every control at least 44 px, focus visible, everything by keyboard.
- Breakpoints stay in px (960 px, 640 px), as in `bundle.css`.

## Approaches

**Cut of the work.** Considered: (a) three pull requests in order: design files and rules, then du for everyone, then the frame; (b) one pull request for everything; (c) design files and rules now, tone and frame later, when tasks arrive. Alex chose to build the frame now (2026-12-19), which rules out (c). (a) is chosen over (b): each part has its own reviewer focus (a file copy, a text and contract change, a UI rebuild) and stays small enough to read.

**Source of the design files.** Considered: (a) rebuild the local `design/` folder from the artifact (its files, its assets and a `tokens.css` generated from `tokens.json`); (b) Alex downloads a fresh export into `design/`. (a) is chosen, so Alex has no extra step. The artifact's text files (`tokens.json`, `components/bundle.css`, the docs) come through its file list. Icons and logos are not in the file list: they are the artifact's assets (blobs), and `design-system.json` maps each file name to its blob id (`assetGroups`). The asset hashes of the logos and the 35 old icons match the files in today's `design/` byte for byte (checked 2026-12-19), and the eight fonts match too; the only new assets are `bell.svg` and `log-out.svg`, with the same root attributes as the other icons. `tokens.json` differs from today's only by the two new size tokens (after `sidebar-w`), so the new `tokens.css` is today's file plus those two lines in that order.

**Form of address.** Considered: (a) remove the mechanism (`FormOfAddress`, `formOfAddress()`, the field in `/me`, the `form` select); (b) keep it and return `du` for every role. (a) is chosen: with one version of every text the mechanism has no job, and a kept switch invites a second form back. If a later language needs a formal form, it gets its own design then.

**Frame.** Considered: (a) a new shell on `wg-app` with the markup of the artifact's navigation; (b) restyle the existing `wg-shell` shell. (a) is chosen: the CSS for the new frame (collapsing, top bar, sticky tab bar) exists only for `wg-app`, and (b) would rebuild it by hand against the token rule.

## Part 1: design files and rules (#112)

- Rebuild `design/` from the artifact as above: `components/bundle.css` and the docs from the file list, `bell.svg` and `log-out.svg` from the assets into `design/assets/Icons/`, `tokens.css` with the two new tokens. Then run `node tools/src/sync-design.ts`. Expected changes in the app: `bundle.css`, `tokens.css` (two new tokens), `public/icons.svg` (two new symbols). Fonts and logos come out unchanged; if they do not, stop and tell Alex.
- Add `bell` and `log-out` to the icon names of the web app.
- Existing pages change their look through the copy alone: cards get rounder corners, the people table gets the quiet look. Check every existing table: in the app it stays `wg-table`; none of them is a document, so none gets `wg-table--doc`. Storybook's accessibility check in light and dark must stay green.
- `docs/agents/ui.md`: add the rules of the new state, in the file's own short style: the app frame and its parts, one primary action per view (normally in the top bar; on a page with its own main decision the top bar's action becomes secondary there), dashboard rules (at most four key figures, cards in the 12-column grid, each card names its target, numbers always as "x of y" or with a word, no sparklines), quiet tables in the app and `wg-table--doc` for documents and exports, cards with `radius-l`. Fix the list of `wg-*` component groups.
- Main design, section 9: remove the template decision and record it as decided where the main design names the templates (Word and PDF templates use the muted gray and the new logo; 2026-12-13, PDF confirmed 2026-12-19). Close #53 through this part's pull request.

## Part 2: du for everyone (#113)

- **Shared package.** Remove `FormOfAddress`, `formOfAddress()` and its test, and the `formOfAddress` field of the `/me` response schema.
- **API.** `/me` no longer sends the field. The access mails (invitation, reset) are written in du; the greeting is "Hallo {name},".
- **Web app.** Remove `I18n.setForm`, the `form` argument that `translate` fills, and `SessionStore.address` (and their test doubles and story setups).
- **Messages.** Each of the 15 German messages with `{form, select, …}` becomes one du text (the current du branch, checked against the tone rules). Messages that avoid the address today stay as they are. The file comments that explain `form` go. English has no `form` select and does not change.
- **Docs.** `AGENTS.md` (the address line becomes: everyone is addressed with "du", several people with "ihr"; there is no "Sie"), `docs/agents/i18n.md` (rule 4 goes; one version of every text, a role-specific content gets its own key), the main design (language line and texts line), the multilingual design (rule 6), the stage 1c design and plan 1c (address at sending time, the Sie rows of the role-change and footer tables, the test "an immediate mail to the management uses Sie", the `form` in the render context of the notification kinds). Plan 1c is not implemented yet, so it changes before anyone builds it.

## Part 3: the dashboard frame (#114)

A new shell on `wg-app` with the markup and classes of the artifact's navigation component, filled with today's pages.

- **Sidebar** (from 960 px). Brand row: the app icon (light and dark file), the wordmark as live text and the WEG address as the small line, linking to the overview. Groups in the artifact's order, each group only when it has an entry the person may use: Beirat with "Übersicht"; Verwaltung with "Personen" (permission `users.manage`). Group titles with an `id` that the list names through `aria-labelledby`. The active entry has `aria-current="page"`. User card at the bottom: avatar with initials, name, role, and a sign-out icon button with `aria-label`.
- **Collapsing.** The round toggle at the sidebar edge sets `data-sidebar="collapsed"` on `wg-app`. Its `aria-label` is fixed, only `aria-expanded` changes, `aria-controls` names the navigation. The choice is kept per device in the settings store, next to theme and text size.
- **Top bar.** Only controls that work today: large text ("Aa", `aria-pressed`) and the theme (moon or sun, `aria-pressed`, label "Dunkles Design") as icon buttons, then the avatar as a link to the settings. The theme button switches between light and dark explicitly; "follow the device" stays available on the settings page. No divider while there is no primary action.
- **Page head.** Each page opens with `wg-pagehead`: overline, title, and a lead where a page has one. The overview greets the person: "Hallo {first name}." followed by today's overview text. The people page keeps "Person einladen" as its primary button: the top bar has no primary action, so the page's is the only one in the view.
- **Footer.** The WEG logo as the sender, the footer line and the version, below the content inside the scrolling column, so the tab bar stays last.
- **Narrow** (below 960 px). The sidebar is gone; the top bar shows the wordmark, large text and the avatar (the theme button hides, as in the artifact). The tab bar lists the same entries as the sidebar plus "Einstellungen", at most four; "Mehr" comes when there are more than four. Sign-out on a narrow screen: the settings page gets a short block at its top, "Angemeldet als {name}" with the sign-out button, so it is reachable without the sidebar. The tab bar sits at the bottom edge of the screen on every page, also on short ones (#91).
- **Skip link** stays the first tab stop and moves focus to `main` without a route change.
- **Tests.** Unit tests for the shell (entries by permission, groups hide when empty, collapse state kept, theme and text size buttons), stories for the shell in light and dark, wide, collapsed and narrow, and end-to-end tests: skip link, navigation by keyboard, collapse survives a reload, tab bar at the bottom of the viewport on the overview in the phone project (#91).
- The old shell CSS (`shell-brand`, `shell-account`) goes. `wg-shell` and `wg-nav` are no longer used.

## Order

Part 1 first: the frame needs the new `bundle.css`, tokens and icons. Parts 2 and 3 both edit the German catalog (different keys) and both touch stories and test doubles of the session; they run one after the other, part 2 before part 3, so the frame is written in du from the start.

## Decided by Alex

- Build the frame now, with the pages that exist (2026-12-19).
- Everyone says du, several people ihr; there is no Sie (2026-12-13, in the corporate design).
- The Word and PDF templates use the muted gray and the new logo (2026-12-13 in the corporate design; PDF confirmed on 2026-12-19).
- Until a person picks a theme, the app follows the device, as today; the corporate design's "light is the default" is not adopted (2026-12-19).

## Calls made by the author

Alex checks these while reading.

1. Three pull requests in the order 1, 2, 3.
2. `design/` is rebuilt from the artifact by the builder, not exported by Alex.
3. The form-of-address mechanism is removed, not set to du.
4. Sidebar groups for today's pages: Beirat (Übersicht) and Verwaltung (Personen, admins only); a group without entries is not shown.
5. The avatar in the top bar links to the settings; there is no profile page or profile menu yet.
6. The theme button in the top bar toggles light and dark; "follow the device" stays on the settings page.
7. On narrow screens the tab bar has Übersicht, Personen (admins) and Einstellungen; sign-out moves into a block at the top of the settings page.
8. The overview's lead greets with the first word of the person's name.
9. Neutral texts that avoid the address stay as they are; only the texts with a Sie form are rewritten.
10. The not-found page stays outside the frame: it serves signed-out visitors too, and a second wildcard route under the shell is not worth it now.

## Left to the builder

- Initials and the role line of the user card (several roles, one-word names).
- Where the collapse state lives in the settings store's stored shape, and whether the boot script applies it before the first paint.
- The exact wording of new message keys, following the tone rules.
- How the end-to-end test measures the tab bar's position.
