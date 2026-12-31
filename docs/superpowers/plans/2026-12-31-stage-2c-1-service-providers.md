# Stage 2c-1: Service Providers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Beirat and HV keep one shared list of service providers with trades and contacts, archive the ones no longer used, and have their contact details deleted automatically three years later.

**Architecture:** Three tables (provider, trades, contacts) behind a repository, one NestJS module with an app permission, and two lazy pages in the web app. A provider is saved as a whole; a revision number refuses a save that is based on an older state. The daily retention job gets one more rule.

**Tech Stack:** NestJS, Drizzle/Postgres, zod/mini in `packages/shared`, Angular (signals, zoneless), Vitest, Storybook, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-31-stage-2c-custom-fields-and-service-providers-design.md`, sections 4, 8 and 9.

## Global Constraints

- Every provider route needs the new app permission `providers.manage`, held by `board` and `property_management` only. An admin without one of these roles gets 403.
- Company is required. Trades: any number, belong to the company. Contacts: any number, each with name (required), function, phone, e-mail. Phone, e-mail, address and note are optional.
- An existing company name is pointed out, not refused. A trade typed in another case takes the spelling in use.
- Archived providers are marked, can be brought back and can still be edited, so contacts can be removed at any time.
- Retention: `PROVIDER_CONTACT_YEARS = 3` after archiving, contacts, phone, e-mail, address and note are deleted; company and trades stay. Bringing back stops the clock.
- Contact details appear in no log, history, URL, error or notification.
- **Not in this plan** (2c-2, because tasks have no providers yet): tasks and number of open tasks on the pages, the names for people without the permission, refusing to delete a provider in use.
- Every route is tested with no session, wrong role, foreign `Origin` (writes) and invalid input.
- German is the source language ("du"); every component has a story; examples use invented companies and people only.
- The initial bundle stays under the 600 kB warning (577.74 kB now): both pages and their code load lazily.

## Review Focus

- Two people edit the same provider: the second save must not silently drop the contact the first one added.
- A long form is closed with Escape or Cancel after typing: the person is asked before anything is lost; a refused save keeps every value.
- Names, phone numbers and addresses as people type them: umlauts, line breaks in the address, `+49 (0) 2631 / 123-45`, leading and trailing spaces, an e-mail with a typo.
- A provider is restored, or archived again, around the retention run: only one archived for the whole three years loses its details.
- A person loses the role while the page is open: the next request answers 403, and no details stay on the screen.

---

### Task 1: Permission and contracts in `packages/shared`

**Files:** Create `packages/shared/src/providers.ts`; Modify `access.ts`, `api.ts`, `auth-api.ts`, `index.ts`; Test `packages/shared/test/providers.test.ts`, `access.test.ts`, the test of `auth-api.ts`.

**Interfaces (Produces):**

```ts
// access.ts: APP_PERMISSIONS gains 'providers.manage' → ['board', 'property_management']
// api.ts: API_PATHS.providers = '/api/providers'; API_ERROR_CODES gains 'provider_changed'
const MAX_COMPANY = 200, MAX_TRADE = 60, MAX_TRADES = 20, MAX_CONTACTS = 30;
// Trimmed; an empty optional text becomes null. phone ≤ 50, e-mail ≤ 254, address ≤ 500, note ≤ 2000.
const providerInputSchema; // { company; trades: string[]; contacts: { name; role; phone; email }[]; phone; email; address; note }
const updateProviderSchema; // providerInputSchema plus revision: int ≥ 1
const providerSchema; // the input's fields plus { id; revision; archivedAt: iso | null }
const providerListResponseSchema; // { providers: Provider[] }
// Case-insensitive and trimmed, for the hint and for trades: 'Example Electrics ' equals 'example electrics'.
function sameName(a: string, b: string): boolean;
```

- [ ] Write failing tests: only spaces as company is refused; optional spaces become null; trades that differ only in case are refused as duplicates; an address keeps its line breaks, a company with one is refused; `max@` is refused; each limit at and one over; `appPermissionsOf(['admin'])` lacks `providers.manage`, `['board']` and `['property_management']` have it.
- [ ] Write a failing test that `meResponseSchema` drops a permission it does not know instead of failing, so an open older app survives the next new permission.
- [ ] Run `pnpm exec vp test run packages/shared`; expect failures. Implement.
- [ ] `pnpm check && pnpm test`, commit `feat(shared): add service provider contracts`.

### Task 2: Tables and routes

**Files:** Create `apps/api/src/db/{provider-tables.ts,providers-repository.ts}`, `apps/api/src/providers/{providers.controller.ts,providers.service.ts,providers.module.ts}`, migration `0016`; Modify `schema.ts`, `app.module.ts`; Test `apps/api/test/providers.test.ts`.

**Interfaces:** Consumes task 1. Produces:

- `service_providers(id, company, phone, email, address, note, revision int default 1, created_by → users, created_at, archived_at null)`; `service_provider_trades(provider_id cascade, trade, position)` with a unique index on `(provider_id, lower(trade))`; `service_provider_contacts(id, provider_id cascade, name, role, phone, email, position)`.
- `GET /api/providers`: all, archived included, sorted by company with `byName`. The list holds full records; there will be some dozens, and search runs in the browser.
- `GET /api/providers/:id`; `POST` → `createdResponseSchema`; `PUT /:id` with `updateProviderSchema`: replaces trades and contacts in one transaction, raises `revision`, answers 409 `provider_changed` when it differs; `POST /:id/archive`, `POST /:id/restore` (idempotent: a second archive keeps the first date); `DELETE /:id`. All but the reads and `POST` answer 204; an unknown id 404.
- Controller: `@RequireAppPermission('providers.manage')`. The time comes from `CLOCK`.

- [ ] Write failing tests: the matrix of Global Constraints per route, with an admin without Beirat as the wrong role; round trip of every field and the order of trades and contacts; a trade takes the spelling another provider uses; two updates with the same revision, where the second is 409 and changes nothing; second archive keeps `archivedAt`; delete removes trades and contacts; a failing write logs no contact detail.
- [ ] Implement; `pnpm --filter @wegweiser/api exec drizzle-kit generate` for the migration (additive only).
- [ ] `pnpm check && pnpm test`, commit `feat(api): add service providers`.

### Task 3: Retention

**Files:** Create `apps/api/src/db/provider-retention.ts`; Modify `retention-rules.ts`, `docs/operations.md`; Test `apps/api/test/retention.test.ts`.

**Interfaces:** `deleteProviderDetails(db: Db, before: Date): Promise<number>`: for providers with `archived_at` before the date that still hold details, deletes the contacts, sets the four fields to null and raises `revision`, in one transaction that locks the rows. Rule `archivedProviders` with `yearsBefore(now, PROVIDER_CONTACT_YEARS)`; the constant lives in `packages/shared/src/providers.ts`, because the page shows the date.

- [ ] Write failing tests with a fixed clock: three years minus a day stays, plus a day goes; company and trades stay; restored stays; archived again counts from the new date; never archived stays; a second run counts 0; an edit with the old revision is 409 afterwards.
- [ ] Implement; add the row to the table in `docs/operations.md`.
- [ ] `pnpm check && pnpm test`, commit `feat(api): delete details of archived providers`.

### Task 4: List page

**Files:** Create `apps/web/src/app/providers/{providers-api.ts,providers-page.ts,.html,.css,.stories.ts,provider-search.ts,phone-href.ts}` with specs, `testing/example-providers.ts`; Modify `app.routes.ts`, `shell/nav-items.ts`, `projects/projects-page.{ts,html}`, catalogs.

**Interfaces (Produces):** `ProvidersApi` (root service, per account like `ProjectsApi`): `providers` resource, `provider(id: Signal<string>)`, `create`, `update`, `archive`, `restore`, `remove`, each `Promise<ApiResult>`, reloading after success. `searchProviders(providers, { text, trade, archived }, tag): Provider[]`.

- Route `dienstleister`, `permissionGuard('providers.manage')`, title and entry "Dienstleister" in the board group, icon `building`, `tabBar: false`. Below 960 px the projects page shows a link to it, for people with the permission.
- Rows: company (link to its page), trades, phone as `tel:` link, "Archiviert" with icon and word. Search over company, trades and contact names, a select of the trades in use, a switch "Archivierte anzeigen" (off). A live region says how many match. Own texts for "none yet" and "none match".
- `tel:` links keep digits and a leading `+` only and drop `(0)`: `+49 (0) 2631 / 123-45` → `tel:+49263112345`. It is `phoneHref(phone: string): string | null` in `phone-href.ts`; without a digit it is null and the text stays plain.

- [ ] Write failing specs: search ignores case and matches umlauts, trade and archive filters combine, `phoneHref` cases, nav entry and guard with and without the permission, account change empties the list, 403 clears it.
- [ ] Implement; stories: filled, empty, no match, failed, narrow, with `play`.
- [ ] `pnpm --filter @wegweiser/web test`, `run test:stories`, commit `feat(web): list service providers`.

### Task 5: Provider page and form

**Files:** Create `apps/web/src/app/providers/{provider-page,provider-dialog,trade-input,contact-fields}.{ts,html,css,stories.ts}` with specs; Modify `app.routes.ts`, catalogs.

**Interfaces:** Consumes `ProvidersApi`, `ConfirmDialogComponent`. `ProviderDialogComponent`: inputs `provider: Provider | null` (null creates), `known: readonly Provider[]` (for the name hint and the trades), `busy`, `problem`; outputs `submitted: ProviderInput`, `dismissed`.

- Route `dienstleister/:id`: details with `tel:` and `mailto:` links, address with its line breaks, contacts as a list, buttons "Bearbeiten", "Archivieren" or "Zurückholen", "Löschen" (asks first, says it cannot be undone). Unknown id shows the not-found page. After creating, the new provider's page opens; after deleting, the list with a message.
- An archived provider shows a banner with the concrete date its contact details are deleted, or that they have been.
- Form: company with the hint "Diese Firma gibt es schon" and a link that opens the existing one in a new tab; trades as removable chips with suggestions (`datalist`), added with Enter or comma; contacts to add and remove, focus on the new name, after removal on the next contact or the add button. Errors stand at their field, the first one gets the focus.
- Closing a changed form asks first. On `provider_changed` the form stays with its values, explains that someone else saved in the meantime, and offers to load their state. It never overwrites.

- [ ] Write failing specs and `play` tests: each rule above; Enter in the trade field does not submit the form; text left in the trade field counts as a trade on saving; saving twice sends once.
- [ ] Implement; stories for the page (active, archived, details deleted) and the form (new, edit, errors, conflict, narrow).
- [ ] `pnpm --filter @wegweiser/web test`, `run test:stories`, `pnpm build` (note the initial bundle), commit `feat(web): show and edit a service provider`.

### Task 6: Help, tour, end-to-end tests, changeset

**Files:** `packages/shared/src/help/{registry,tour}.ts`, help and tour catalogs in all languages, `e2e/screenshots/shots.ts`, `e2e/tests/{providers,a11y,tour}.spec.ts`, `docs/agents/security.md` (the permission), `.changeset/service-providers.md`.

- [ ] Guide `projects-providers` "Dienstleister pflegen" (topic `projects`, permission `providers.manage`): adding, finding, archiving, the three years, and that notes hold only what the work needs. Glossary: `serviceProvider`, `trade`. One screenshot of the page.
- [ ] Tour step `providers` after `projects`: permission, route `projekte`, anchor `providers` on the sidebar entry and on the projects page's link, so it is found on narrow screens too.
- [ ] e2e: create with two trades and two contacts, search, edit, archive, restore, delete; keyboard only; a person with the role Hauspersonal finds neither entry nor page nor API answer; axe in light and dark; phone project through the projects page.
- [ ] Changeset: `@wegweiser/api` and `@wegweiser/web` minor. Never list `@wegweiser/shared`.
- [ ] `pnpm run ci`, commit `docs: add help for service providers`.

## Delivery

One pull request that closes the issue of this plan. Nothing has to be set up; the migration only adds tables. On the deploy, an app that is still open in a browser may need a reload, because it does not know the new permission yet.
