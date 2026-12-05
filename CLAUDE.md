# WEGweiser

Internal, non-public web app of the Verwaltungsbeirat (advisory board) of a WEG (homeowners' association). It replaces Asana, Google Drive, e-mail scheduling and the board's calendar with one shared system for the board (Beirat) and the property management (Hausverwaltung, HV). It will run at `beirat.weg-ths.de`. The public site at `weg-ths.de` is a separate, later project. Operator: Alex, chairman of the board.

## Source of truth

- Design: `docs/superpowers/specs/2026-12-01-wegweiser-design.md` (approved). Read it before any work. Section 9 lists the open decisions; do not guess them, ask Alex.
- Plans: `docs/superpowers/plans/`. The work is split into six stages (foundation, tasks, appointments, meetings and protocols, approval flows, long-term planning), each with its own plan.

## Language

- Code, comments, commit messages and repository docs are English.
- All user-facing text is German: clear, factual, no jargon, no emojis. Address by role: Beirat = informal "du", HV, owners and guests = formal "Sie".

## Stack and constraints

- TypeScript on Cloudflare (Workers, D1, R2, Cron Triggers). Framework and libraries are chosen in the stage 1 plan.
- Keep schema and data access behind a thin layer so the app can move to an EU managed host if Cloudflare cannot meet EU residency or the data processing agreement (decided by Alex).
- Budget: under 25 EUR per month, aim for about 5 EUR. Prefer low maintenance.
- Two-factor authentication is mandatory. Sign-in only by admin invitation.
- Amounts (costs, reserve) are visible only to the roles Beirat and HV.
- Audit history of costs, resolutions, approvals, rights and reserve corrections is append-only. Documents have retention periods with automatic deletion.
- Deadlines are always concrete dates, never ranges.

## Design system (binding)

- Source: https://claude.ai/artifact/KcwzrdPQhbBCYGKfdABPyu. A local copy may exist in `design/`; it is ignored by git and only helps with setup. The app must carry the files it needs itself: tokens, `bundle.css`, fonts and logos are copied into the app's own source tree.
- All colors, type sizes, spacing and radii come from tokens as CSS variables (`var(--…)`). No hex values or pixel sizes in components. If something is missing, add a token first.
- Use the `wg-*` component classes from `bundle.css` (buttons, fields, cards, lists, tables, status, dialog, navigation, approval).
- Theme via `data-theme="light|dark"`, following the system by default and switchable in settings. Text size normal 17 px, large 20 px via `data-textsize="large"`, also switchable. Many users are older.
- Fonts are EB Garamond (titles, headings) and Lato (body, tables), self-hosted. No Google Fonts or other external services (GDPR).

## Logos

- WEG logo (the association's own logo) is the sender: sign-in page, footer, PDF and mail exports. WEGweiser logo is the product.
- Logo files are never redrawn, distorted, cropped, recolored or given effects. Light version in light mode, dark version in dark mode. On `brand` areas and photos use the light version on a white plate. Minimum width 240 px, clear space one quarter of the logo height.
- The wordmark is live text in the app: `<span class="wg-wordmark">WEG<em class="wg-wordmark__weiser">weiser</em></span>`, spelled exactly `WEGweiser`, never below 1.375 rem.
- Favicon: use the app icon SVG; generate PNG sizes 32, 180, 192, 512 from it at build time.

## Accessibility (binding)

- Text contrast at least 4.5:1, UI elements and large text at least 3:1, in light and dark. Check every new color pair.
- The gray #8A8A8A is not allowed as text color; use `text-muted`.
- Status is always shown with icon and word, never color alone.
- Controls are at least 44 px high, focus is always visible, everything works by keyboard.

## Working rules

- Test first, small commits, Conventional Commits.
- Ask Alex before deciding anything listed in section 9 of the design.
