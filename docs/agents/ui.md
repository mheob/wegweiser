# UI rules: design system, logos, accessibility

Read this before you touch anything the user sees: components, styles, templates, logos, favicons, colors. All rules here are binding.

Visible text is a message key, never a literal in a template or in code: see `docs/agents/i18n.md`. Layout holds for longer texts: no fixed widths for labels and buttons.

## Design system

- Source: https://claude.ai/artifact/KcwzrdPQhbBCYGKfdABPyu. A local copy may exist in `design/`; it is ignored by git and only helps with setup. The app must carry the files it needs itself: tokens, `bundle.css`, fonts and logos are copied into the app's own source tree.
- All colors, type sizes, spacing and radii come from tokens as CSS variables (`var(--…)`). No hex values or pixel sizes in components. If something is missing, add a token first.
- The one exception is `apps/web/public/manifest.webmanifest`: a web app manifest cannot read CSS variables, so its `theme_color` and `background_color` repeat the light theme's `--brand` and `--bg` as hex values. Change them together with the tokens.
- Use the `wg-*` component classes from `bundle.css` (buttons, fields, cards, lists, tables, status, dialog, navigation, approval, app frame `wg-app`, key figures `wg-stat`, goal progress `wg-meter`, activity feed `wg-feed`, avatar `wg-avatar`, icon tile `wg-tile`, dashboard grid `wg-dash`, info popover `wg-info` and `wg-popover` with `wg-heading-row`, the guided tour's popover and ring in `apps/web/src/app/tour/`: the ring is two lines of different color, so it shows on light and dark ground and without color).
- The info popover: a `wg-iconbtn wg-info__btn` with the `info` icon and `aria-expanded`/`aria-controls`, next to a page title or field label inside `wg-heading-row`. It opens on click, tap, Enter or Space (never on hover alone), closes on Escape, on the close button and on a click outside, and returns focus to the button. One popover is open at a time. It holds one to three sentences and an optional link to the guide, never errors or required information. Below 640 px it becomes a bottom sheet.
- The info hint component is `app-info-hint` (`apps/web/src/app/help/`): `<app-info-hint hint="passkey" />` inside a `wg-heading-row` next to the title or label. The id is an entry of `HINTS` (`packages/shared/src/help/hints.ts`), which names the texts and the guide of the link "Mehr in der Hilfe". Never write the popover markup by hand.
- Tables in the app are quiet (`wg-table`); the template look with the red head is only for documents and exports (`wg-table--doc`). Cards (`wg-card`, also outlined boxes such as `wg-card--outlined`) use `radius-l`; banners, icon tiles and stacked table rows use `radius-m`.
- The shell (`apps/web/src/app/shell/`) owns the frame: sidebar, top bar, footer and tab bar. Every page in it opens with `wg-pagehead` and has at most one primary button, because the top bar has none yet.
- Theme via `data-theme="light|dark"`, following the system until a person picks one (Alex, 2026-12-19), switchable in settings. Text size normal 17 px, large 20 px via `data-textsize="large"`, also switchable. Many users are older.
- `apps/web/public/boot-theme.js`, which `apps/web/src/index.html` loads before the app, sets `data-theme` and `data-textsize` on `<html>` before the first paint. It is a file, not an inline script, because the Content Security Policy allows only `script-src 'self'`. The production build therefore loads the global stylesheet render-blocking (`inlineCritical: false` in `angular.json`): Angular's critical CSS inlining would keep only the rules that match the static page, so the dark theme and the large text size would arrive after the first paint.
- Fonts are EB Garamond (titles, headings) and Lato (body, tables), self-hosted. No Google Fonts or other external services (GDPR).

## Layout

- Every signed-in page sits in `wg-app`: sidebar with groups (collapsible to icons), sticky top bar, page head with overline, title, at most one lead sentence and at most two secondary actions, tab bar below 960 px (`wg-shell` and `wg-nav` are not used).
- One primary button per view: normally the top bar's main action. A page with its own main decision makes the top bar's action secondary there.
- Dashboards show at most four key figures and cards in the 12-column grid `wg-dash`. Each card names its target with a link text from a message key (for example "Alle ansehen" in German, not a literal). Numbers read "x von y" or carry a word. No sparklines or trend lines as decoration.

## Logos

- WEG logo (the association's own logo) is the sender: sign-in page, footer, PDF and mail exports. WEGweiser logo is the product.
- Logo files are never redrawn, distorted, cropped, recolored or given effects. Light version in light mode, dark version in dark mode. On `brand` areas and photos use the light version on a white plate. Minimum width 240 px, clear space one quarter of the logo height.
- The wordmark is live text in the app: `<span class="wg-wordmark">WEG<em class="wg-wordmark__weiser">weiser</em></span>`, spelled exactly `WEGweiser`, never below 1.375 rem.
- Favicon: use the app icon SVG; generate PNG sizes 32, 180, 192, 512 from it at build time.

## Accessibility

- Text contrast at least 4.5:1, UI elements and large text at least 3:1, in light and dark. Check every new color pair.
- The gray #8A8A8A is not allowed as text color; use `text-muted`.
- Status is always shown with icon and word, never color alone.
- Controls are at least 44 px high, focus is always visible, everything works by keyboard. Sticky bars come with a matching `scroll-padding` (`styles.css`, `--topbar-h`, `--tabbar-h`), so focus never hides under them.
