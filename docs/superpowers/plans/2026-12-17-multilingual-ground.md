# Multilingual Ground Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every person has a language, and every text the app produces comes from a translation file: the interface, page titles, e-mails. German stays the default and the fallback. English is complete but only a test language until Alex names the real ones.

**Architecture:** One message catalog in `packages/shared`, a flat typed key space per language, formatted with ICU (`intl-messageformat`). The web app and the API use the same catalog and formatter, so a key and its plural or `du`/`Sie` variants mean the same everywhere. German is bundled; other languages are separate chunks loaded when needed, so there is one build and no reload on a switch. A person's language lives on the user row; the browser keeps a copy for the signed-out pages. Two guard tests make the migration checkable: a catalog check (same keys and arguments in every language) and a literal-text check that forbids German in templates and code outside the catalog, with a shrinking allow-list while the existing pages are migrated.

**Tech Stack:** Everything from plans 1a and 1b, plus `intl-messageformat` 12.2.1 (two small dependencies: `@formatjs/icu-messageformat-parser`, `@formatjs/fast-memoize`) and, as a dev dependency of `packages/shared`, `@formatjs/icu-messageformat-parser` 3.5.23 for the catalog check.

**Spec:** `docs/superpowers/specs/2026-12-17-multilingual-design.md` (the spec for this plan), `docs/superpowers/specs/2026-12-01-wegweiser-design.md` (the main design). Epic: #103.

**Deviations from the spec** (the first two are fixed in the spec by Task 15):
- The spec leaves the library to the builder. This plan uses `intl-messageformat` with a thin Angular wrapper instead of Transloco or ngx-translate: the API renders e-mails from the same catalog, and a second formatter there could differ from the web one on plurals and `select`.
- The spec lists `Content-Language` on API responses. API responses carry only codes, never translated text, so there is nothing to label; the header is not built.
- Plan 1b is already built, so its pages are migrated in Tasks 10 to 13 instead of being adapted. Plan 1c is adapted in the pull request that adds this plan.

## Global Constraints

- **Languages:** `LOCALES = ['de', 'en']`. German is the source and the fallback. English is a test language: complete, but not offered to people (`OFFERED_LOCALES = ['de']`). Alex names the first real extra language before it ships; it needs a human or reviewed translation.
- **No text in code:** every text a person sees or reads is a message key. German appears only in `packages/shared/src/i18n/messages/de/`. Operator tools (the first-admin command, config errors) stay English and are not translated.
- **Not translated:** what people write (tasks, comments, minutes, resolutions, file names, names), and language names, which are shown in their own language (`LOCALE_NAMES`).
- **Dates:** concrete days in Berlin time, never relative. German `08.01.2027`, English `8 January 2027` (a numeric English date is ambiguous).
- **Address:** German keeps "du" for the Beirat and "Sie" for everyone else. One message carries both with `{form, select, du {…} Sie {…} other {…}}`; a language without the distinction may leave `form` out.
- **Keys:** flat, dotted, camelCase segments, the first segment is the namespace and the file name (`shell.skipLink` lives in `messages/de/shell.ts`).
- **No external services:** language files are served from the app's own origin (CSP `script-src 'self'`); no CDN, no translation platform (GDPR).
- **Accessibility:** `<html lang>` follows the language; a text in another language than the page (a language name) carries its own `lang`. Layout holds for longer texts: no fixed widths for labels and buttons; the 44 px targets and text sizes of `docs/agents/ui.md` stay.
- **Plan 1a/1b rules apply:** tokens and `wg-*` classes, Angular rules (`inject()`, templates in files), test imports from `vite-plus/test`, catalog dependencies (`pnpm check:catalog`), invented example data, Conventional Commits through the `commit-and-pr` skill.

## Review Focus

Failure modes the spec implies but a task's happy path would not show, most likely first. Each has a test in the task named.

1. An English reader gets an ambiguous date (`08/01/2027`). → Task 1.
2. A name or other typed text with ICU characters (`{`, `'`, `<`) shows up changed or breaks the message. → Task 2 and Task 5.
3. A stored or sent language the app does not know (`"xx"`, damaged storage, `PUT {locale: "xx"}`) gives a blank page or a 500. It must give German, or `400 invalid_request`. → Tasks 4 and 6.
4. Two quick language switches: the first file arrives last and wins. → Task 6.
5. The server refuses to save the language (offline, 5xx): the page shows a language the server does not hold. → Task 7.

## File structure

- `packages/shared/src/i18n/`: `locales.ts` (the languages and the choice among them), `format.ts` (`Intl` helpers), `translator.ts` (formatting and loading), `messages/<locale>/<namespace>.ts` plus `messages/<locale>/index.ts` (the catalog).
- `apps/web/src/app/i18n/`: `i18n.ts` (the language state and `translate`), `t-pipe.ts`, `locale-api.ts`, `locale-applier.ts`, `language-choice.ts`, `language-fieldset.*`, `title-strategy.ts`, `offered-locales.ts`.
- `apps/web/.storybook/translate.ts`: `t` for story `play` functions.
- `tools/test/no-literal-text.test.ts` and `tools/test/support/unmigrated.ts`: the literal-text guard and its shrinking allow-list.

---

### Task 1: Languages and date formats in `packages/shared`

**Files:**
- Create: `packages/shared/src/i18n/locales.ts`, `packages/shared/src/i18n/format.ts`
- Modify: `packages/shared/src/index.ts` (export both), delete `packages/shared/src/berlin-date.ts` (its function moves into `format.ts`; keep the export name)
- Test: `packages/shared/test/locales.test.ts`, `packages/shared/test/format.test.ts` (the old `berlin-date.test.ts` moves here)

**Interfaces:**
- Produces:
  - `LOCALES`, `type Locale`, `DEFAULT_LOCALE: Locale` (`'de'`), `OFFERED_LOCALES: readonly Locale[]` (`['de']`), `LOCALE_NAMES: Readonly<Record<Locale, string>>` (`Deutsch`, `English`), `localeSchema` (zod/mini enum of `LOCALES`).
  - `isLocale(value: unknown): value is Locale`
  - `pickLocale(candidates: readonly string[], offered: readonly Locale[] = OFFERED_LOCALES): Locale`
  - `intlTag(locale: Locale): string` (`de-DE`, `en-GB`)
  - `formatBerlinDate(date: Readonly<Date>, locale: Locale = DEFAULT_LOCALE): string`

- [ ] **Step 1: Write the failing tests**

```ts
// locales.test.ts
it('picks the first candidate whose language is offered', () => {
	expect(pickLocale(['fr-FR', 'EN_gb', 'de'], ['de', 'en'])).toBe('en');
});
it('matches on the language, not the region', () => {
	expect(pickLocale(['de-AT'], ['de', 'en'])).toBe('de');
});
it('falls back to German for nothing, garbage or a language that is not offered', () => {
	expect(pickLocale([])).toBe('de');
	expect(pickLocale(['', '*', 'x'])).toBe('de');
	expect(pickLocale(['en-GB'])).toBe('de'); // English is not offered by default
});
it('knows a language only if it is in LOCALES', () => {
	expect(isLocale('en')).toBe(true);
	expect(isLocale('xx')).toBe(false);
	expect(isLocale(undefined)).toBe(false);
});

// format.test.ts: instant 2027-01-07T23:30:00Z is 8 January in Berlin
it('writes a German date as dd.MM.yyyy in Berlin time', () => {
	expect(formatBerlinDate(new Date('2027-01-07T23:30:00Z'))).toBe('08.01.2027');
});
it('writes an English date with the month name, so it cannot be read two ways', () => {
	expect(formatBerlinDate(new Date('2027-01-07T23:30:00Z'), 'en')).toBe('8 January 2027');
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `vp test run packages/shared/test/locales.test.ts packages/shared/test/format.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement** `locales.ts` and `format.ts` as in Interfaces. `pickLocale` lowercases each candidate, takes the part before `-` or `_`, and returns the first one that is in `offered`. `formatBerlinDate` keeps the 2-digit options of the old file for `de` and uses `{ day: 'numeric', month: 'long', year: 'numeric' }` for `en`, both with `timeZone: 'Europe/Berlin'` and `intlTag(locale)`; build one `Intl.DateTimeFormat` per locale once.
- [ ] **Step 4: Run the tests** (as Step 2) and `vp test run packages/shared`. Expected: PASS; callers of `formatBerlinDate` with one argument still compile.
- [ ] **Step 5: Commit** `feat(shared): add languages and locale-aware dates`.

### Task 2: Message catalog and translator

**Files:**
- Create: `packages/shared/src/i18n/translator.ts`, `packages/shared/src/i18n/messages/de/index.ts`, `de/roles.ts`, `packages/shared/src/i18n/messages/en/index.ts`, `en/roles.ts`
- Modify: `pnpm-workspace.yaml` (catalog `intl-messageformat: ^12.2.1`, with the newest version the guards allow), `packages/shared/package.json` (dependency), `packages/shared/src/index.ts`
- Test: `packages/shared/test/translator.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `type Messages` (a readonly record from every key of the German catalog to `string`), `type MessageKey = keyof Messages`, `type MessageParams = Readonly<Record<string, string | number | Date>>`, `type Translator = (key: MessageKey, params?: MessageParams) => string`.
  - `germanTranslator: Translator` (German bundled, synchronous).
  - `loadMessages(locale: Locale): Promise<Messages>` (German answers at once, the others by dynamic `import()`).
  - `createTranslator(locale: Locale, messages: Readonly<Record<string, string>>): Translator`: a key missing from `messages` falls back to the German message, a key missing from both returns the key; it never throws for a missing key.
  - `getTranslator(locale: Locale): Promise<Translator>` (loads the locale's catalog with a dynamic `import()`, caches per locale, German never loads anything) and `peekTranslator(locale: Locale): Translator | undefined` (the cached one, synchronous).
  - The `en` catalog is typed `Messages`, so a missing or extra key fails the type check.
- First messages: `roles.admin`, `roles.board`, `roles.house_staff`, `roles.owner`, `roles.property_management`, `roles.resident` with the texts of `ROLE_LABELS` in German; in English `Admin`, `Advisory board`, `House staff`, `Owner`, `Property management`, `Resident`. `ROLE_LABELS` stays until Task 13.

- [ ] **Step 1: Write the failing tests.** Messages the test needs are passed to `createTranslator`; the test casts its keys with `as MessageKey`.

```ts
const key = (name: string) => name as MessageKey;

it('formats plurals', () => {
	const t = createTranslator('de', { 'x.n': '{count, plural, one {# Person} other {# Personen}}' });
	expect(t(key('x.n'), { count: 1 })).toBe('1 Person');
	expect(t(key('x.n'), { count: 2 })).toBe('2 Personen');
});
it('picks the du or Sie variant', () => {
	const t = createTranslator('de', { 'x.f': '{form, select, du {dein} Sie {Ihr} other {Ihr}} Zugang' });
	expect(t(key('x.f'), { form: 'du' })).toBe('dein Zugang');
	expect(t(key('x.f'), { form: 'Sie' })).toBe('Ihr Zugang');
});
it('formats numbers for the language', () => {
	expect(createTranslator('de', { 'x.n': '{n, number}' })(key('x.n'), { n: 1234.5 })).toBe('1.234,5');
	expect(createTranslator('en', { 'x.n': '{n, number}' })(key('x.n'), { n: 1234.5 })).toBe('1,234.5');
});
it('shows typed text as it is, with ICU characters in it', () => {
	const t = createTranslator('de', { 'x.g': 'Hallo {name},' });
	expect(t(key('x.g'), { name: "O'Neil {x} <b>" })).toBe("Hallo O'Neil {x} <b>,");
});
it('falls back to German for a key the language lacks, and to the key for an unknown one', () => {
	const t = createTranslator('en', {});
	expect(t('roles.board')).toBe('Beirat');
	expect(t(key('nope.nothing'))).toBe('nope.nothing');
});
it('loads English once and answers roles.board in English', async () => {
	const t = await getTranslator('en');
	expect(t('roles.board')).toBe('Advisory board');
	expect(await getTranslator('en')).toBe(t);
	expect(peekTranslator('en')).toBe(t);
});
```

- [ ] **Step 2: Run:** `vp test run packages/shared/test/translator.test.ts`. Expected: FAIL.
- [ ] **Step 3: Add the dependency** (`pnpm add --filter @wegweiser/shared intl-messageformat@catalog:`; check the catalog entry, then `pnpm check:catalog`).
- [ ] **Step 4: Implement** `translator.ts`. One `IntlMessageFormat` per locale and key, created lazily and cached. `de/index.ts` spreads the namespace files into one `as const` object; `en/index.ts` exports `en: Messages`. `getTranslator('de')` returns `germanTranslator`.
- [ ] **Step 5: Run** `vp test run packages/shared` and `vp check`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(shared): add the message catalog and translator`.

### Task 3: Catalog guard

**Files:**
- Modify: `packages/shared/package.json` (dev dependency `@formatjs/icu-messageformat-parser: catalog:`), `pnpm-workspace.yaml`
- Test: `packages/shared/test/messages.test.ts`

**Interfaces:** Consumes `LOCALES`, `loadMessages` (exported from `translator.ts` for this test: `loadMessages(locale: Locale): Promise<Messages>`).

- [ ] **Step 1: Write the tests** (they pass on the two role namespaces; they guard every later task):
  - `'every language has exactly the keys of German'`: for each `LOCALES`, the key sets are equal.
  - `'every message parses'`: `parse(message)` does not throw for any key and language.
  - `'every language uses the arguments of German, with the same types'`: collect `name → type` (`argument`, `number`, `date`, `time`, `plural`, `select`, `tag`) from the parsed AST, nested options included. Equal per key, except that a language without the du/Sie distinction may omit the `select` argument named `form`.
  - `'no message is empty'`.
  - `'keys start with their file name'`: `import.meta.glob` the files of `messages/de/*.ts` (not `index.ts`) and check `key.startsWith(`${basename}.`)`.
- [ ] **Step 2: Run:** `vp test run packages/shared/test/messages.test.ts`. Expected: PASS. Then break one English role text's argument in a scratch edit to see it fail, and revert.
- [ ] **Step 3: Commit** `test(shared): guard the message catalog`.

### Task 4: A language on the user (API and database)

**Files:**
- Modify: `packages/shared/src/auth-api.ts`, `packages/shared/src/api.ts`, `apps/api/src/db/auth-tables.ts`, `apps/api/src/db/users-repository.ts`, `apps/api/src/db/sign-in-methods.ts`, `apps/api/src/auth/me.controller.ts`, `apps/api/src/users/users.service.ts`
- Create: `apps/api/drizzle/0002_locale.sql` and its `meta` (generated: `pnpm --filter @wegweiser/api db:generate -- --name locale`)
- Test: `apps/api/test/me.test.ts`, `apps/api/test/users.test.ts`, `packages/shared/test/auth-api.test.ts`

**Interfaces:**
- Produces:
  - Column `users.locale` (`text not null default 'de'`, check constraint over `LOCALES`; reuse `sqlList` from `user-tables.ts` by moving it to `#/db/sql-list` if both files need it).
  - `meResponseSchema` and `personSchema` gain `locale: localeSchema`; `inviteRequestSchema` gains `locale: optional(localeSchema)`; new `setLocaleRequestSchema = object({ locale: localeSchema })` and `type SetLocaleRequest`; `API_PATHS.meLocale = '/api/me/locale'`.
  - `PUT /api/me/locale` answers `204`; it needs a session and is allowed during setup (`@AllowDuringSetup()`, with the one-line reason), like `/api/me`.
  - `NewUser.locale: Locale` (the service passes `input.locale ?? DEFAULT_LOCALE`), `UserRecord.locale`, `UsersRepository.setLocale(userId: string, locale: Locale): Promise<void>`, `PrincipalData.locale`.

- [ ] **Step 1: Write the failing tests:**
  - `me.test.ts`: `'me answers the locale, German by default'`; `'PUT /api/me/locale stores a known language'` (204, then `me` says `en`); `'refuses an unknown language'` (`{ locale: 'xx' }` → 400 `{ error: 'invalid_request' }`, the stored value unchanged); `'needs a session'` (401 `unauthenticated`); `'works for a person whose setup is open'` (use the helper of `test/support/users.ts` that makes one); `'refuses a write without the right Origin'` (the guard applies, as for the other writes).
  - `users.test.ts`: `'invites with a language and lists it'`; `'an invitation without a language gets German'`; `'refuses an invitation with an unknown language'` (400).
  - `auth-api.test.ts`: the schemas accept `de` and `en`, reject `xx`, and `locale` is optional on invite.
  - Update every fixture and helper that builds a `MeResponse` or `Person` (`apps/web/src/app/auth/testing/example-people.ts`, `fake-people-api.ts`, e2e helpers) with `locale: 'de'`.
- [ ] **Step 2: Run** `vp test run apps/api/test/me.test.ts apps/api/test/users.test.ts packages/shared/test/auth-api.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** column, migration, schemas, repository, `loadPrincipalData`, controller route and service as in Interfaces. Do not add `locale` to Better Auth's `additionalFields`: Better Auth never creates users here (`validateUserInfo`); `auth-core.test.ts` must stay green.
- [ ] **Step 4: Run** `vp test run apps/api packages/shared` (the migration test applies `0002` on a fresh database). Expected: PASS. Run `pnpm --filter @wegweiser/web test` too: the schema change touches web fixtures.
- [ ] **Step 5: Commit** `feat(api): store a language per person`.

### Task 5: E-mails in the recipient's language

**Files:**
- Create: `packages/shared/src/i18n/messages/de/mail.ts`, `en/mail.ts` (keys `mail.access.invite.subject`, `.greeting`, `.intro`; `mail.access.reset.subject`, `.greeting`, `.intro`; `mail.access.expiry` with `{date}`; `mail.access.farewell`; `mail.access.signature`)
- Modify: `apps/api/src/mail/access-mails.ts`, `apps/api/src/users/users.service.ts` (the `Recipient` carries `locale`; `deliver` awaits the mail)
- Test: `apps/api/test/access-mails.test.ts`, `apps/api/test/users.test.ts`

**Interfaces:**
- Consumes: `getTranslator`, `formatBerlinDate(date, locale)`, Task 4.
- Produces: `accessMail(input: Readonly<AccessMailInput>): Promise<Omit<OutgoingMail, 'to'>>` where `AccessMailInput` gains `locale: Locale`. The `du`/`Sie` choice is the `form` argument from `formOfAddress(input.roles)`, inside the messages.

- [ ] **Step 1: Write the failing tests.** Keep every existing German assertion of `access-mails.test.ts` (invite and reset, du and Sie: the text must stay byte-identical, this is the regression guard). Add:
  - `'writes the English invitation'`: subject `Invitation to WEGweiser`, body contains the link on its own line and `The link is valid until 8 January 2027 and works only once.`
  - `'writes the English reset mail'`.
  - `'shows a name with ICU characters as typed'`: name `O'Neil {x} <b>` gives a greeting containing exactly that.
  - `users.test.ts`, `'mails an English invitation to a person invited in English'` (memory mail sender; the first-admin and German cases stay as they are).
- [ ] **Step 2: Run** `vp test run apps/api/test/access-mails.test.ts apps/api/test/users.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Move the German wordings of `WORDINGS` into `mail.ts` unchanged, each `du`/`Sie` pair as one message with `{form, select, …}`. The English texts say the same without a `form` select. `accessMail` builds the body from the translated parts as today (paragraphs separated by a blank line, link alone on a line).
- [ ] **Step 4: Run** `vp test run apps/api packages/shared`. Expected: PASS (the catalog guard from Task 3 passes with the new namespace).
- [ ] **Step 5: Commit** `feat(api): send access mails in the recipient's language`.

### Task 6: Language state in the web app

**Files:**
- Create: `apps/web/src/app/i18n/i18n.ts`, `apps/web/src/app/i18n/t-pipe.ts`
- Modify: `apps/web/src/app/settings/settings-store.ts` (+ `.spec.ts`), `apps/web/src/app/app.config.ts`, `apps/web/public/boot-theme.js`, `apps/web/src/index.html` (comment only if needed)
- Test: `apps/web/src/app/i18n/i18n.spec.ts`, `apps/web/src/app/i18n/t-pipe.spec.ts`, `tools/test/boot-theme.test.ts`

**Interfaces:**
- Consumes: `getTranslator`, `peekTranslator`, `germanTranslator`, `pickLocale`, `isLocale`, `Locale`, `MessageKey`, `MessageParams`.
- Produces:
  - `SettingsStore.language: Signal<Locale | null>` (`null` follows the browser) and `setLanguage(locale: Locale | null): void`, stored as `language` in `wg.settings`; an unknown or damaged value leaves `null`.
  - `I18n` (root service):
    - `locale: Signal<Locale>`, the language of the translator in use.
    - `translate(key: MessageKey, params?: MessageParams): string`, which reads signals and adds the current `form` argument unless the caller gave one.
    - `setForm(form: FormOfAddress): void`.
    - `use(locale: Locale): Promise<boolean>`: loads, then applies and sets `<html lang>`; `true` when applied, `false` when a later `use` superseded it or the file could not be loaded (the current language stays).
    - `init(): Promise<void>`: resolves `settings.language() ?? pickLocale(navigator.languages)` and awaits `use`.
    - The loader is an injection token `MESSAGE_LOADER` (default `getTranslator`) so tests can delay it. The constructor starts from `peekTranslator(initial) ?? germanTranslator`, so a language that is already loaded applies synchronously.
  - `TPipe` (`name: 't'`, `pure: false`): `transform(key: MessageKey, params?: MessageParams): string`, which calls `I18n.translate`. The key is typed, so a wrong key fails `ng build`.
  - `app.config.ts`: `provideAppInitializer(() => inject(I18n).init())`.
  - `boot-theme.js` sets `document.documentElement.lang` from `wg.settings.language` when it matches `/^[a-z]{2}$/`.

- [ ] **Step 1: Write the failing tests.**
  - `settings-store.spec.ts`: `'keeps a chosen language'`, `'ignores an unknown stored language'` (Review Focus 3: `{"language":"xx"}` and damaged JSON give `null`).
  - `i18n.spec.ts`: `'starts in German'`; `'use switches the texts and html lang'`; `'ignores an older load that arrives after a newer one'` (Review Focus 4: a loader that resolves `en` late and `de` early; `use('en')` then `use('de')` ends in `de`, the first call resolves `false`); `'keeps the language when a file cannot be loaded'` (loader rejects, `use` resolves `false`, `locale()` unchanged); `'init takes the stored language'`; `'init takes the browser language among the offered ones'` (stub `navigator.languages`; offered is `de` only, so `['en-GB']` gives `de`); `'adds the form of address'` (a message with `{form, select, …}` after `setForm('du')`).
  - `t-pipe.spec.ts`: a host with `{{ 'roles.board' | t }}` shows `Beirat`, then after `use('en')` and `fixture.whenStable()` shows `Advisory board`.
  - `tools/test/boot-theme.test.ts`: runs `apps/web/public/boot-theme.js` in `node:vm` with fake `localStorage`, `matchMedia` and `document`; `'sets lang from a stored language'`, `'ignores a stored language that is not two letters'`, `'does not throw when storage is blocked'`.
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web test` and `vp test run tools`. Expected: FAIL.
- [ ] **Step 3: Implement** as in Interfaces. Add `'language'` to the key list that `SettingsStore.write` passes to `JSON.stringify`, and update the comments in `boot-theme.js` and `settings-store.ts` that describe the stored shape.
- [ ] **Step 4: Run** the same commands, then `pnpm --filter @wegweiser/web run build`. Expected: PASS and no new budget warning (`initial` budget is 500 kB warn); if the budget warns, report the size.
- [ ] **Step 5: Commit** `feat(web): add the language state and the t pipe`.

### Task 7: Choosing the language

**Files:**
- Create: `apps/web/src/app/i18n/{offered-locales,locale-api,locale-applier,language-choice,title-strategy}.ts`, `apps/web/src/app/i18n/language-fieldset.{ts,html,stories.ts}`, `packages/shared/src/i18n/messages/{de,en}/settings.ts` (the keys of the new parts only: `settings.language.legend`, `settings.language.failed`, `pages.title.*` come with Task 10)
- Modify: `apps/web/src/app/settings/settings-page.{ts,html}`, `apps/web/src/app/app.config.ts`, `apps/web/src/app/auth/testing/fake-session-store.ts`
- Test: `apps/web/src/app/i18n/language-choice.spec.ts`, `locale-applier.spec.ts`, `title-strategy.spec.ts`, the story `language-fieldset.stories.ts`

**Interfaces:**
- Produces:
  - `OFFERED_LOCALES_TOKEN: InjectionToken<readonly Locale[]>` (root, default `OFFERED_LOCALES`).
  - `LocaleApi.save(locale: Locale): Promise<boolean>` (`PUT API_PATHS.meLocale`, `true` on 204).
  - `LocaleApplier`: an initializer-created service whose `effect` applies the signed-in person's language (`I18n.use(me.locale)`, `settings.setLanguage(me.locale)`) and form of address (`I18n.setForm(session.address())`, `'Sie'` signed out). Writes inside `untracked`.
  - `LanguageChoice.choose(locale: Locale): Promise<boolean>`: signed out: `I18n.use`, `settings.setLanguage`, `true`. Signed in: `LocaleApi.save` first; on failure return `false` and change nothing (Review Focus 5); on success `I18n.use`, `settings.setLanguage`, then `session.refresh()`.
  - `LanguageFieldset` (`app-language-fieldset`): input `value: Locale`, output `picked: Locale`; a radio per offered language labelled with `LOCALE_NAMES[locale]` and `lang` set to that locale; renders nothing when fewer than two languages are offered.
  - `TitleStrategy` subclass `I18nTitleStrategy`: a route `title` is a message key; the strategy sets `document.title` to its translation and sets it again when the language changes. Registered with `{ provide: TitleStrategy, useClass: I18nTitleStrategy }`.
  - The settings page shows the fieldset (when two or more are offered) bound to `LanguageChoice`, and a `wg-hint` problem text `settings.language.failed` when `choose` returned `false`.

- [ ] **Step 1: Write the failing tests.**
  - `language-choice.spec.ts`: `'signed out: uses and remembers the language'`; `'signed in: saves first, then switches'`; `'signed in: a refused save changes nothing and answers false'` (the `LocaleApi` fake returns `false`; `I18n.locale()` and `settings.language()` unchanged).
  - `locale-applier.spec.ts`: `'applies the language and the form of address of the signed-in person'`; `'goes back to Sie when signed out'`.
  - `title-strategy.spec.ts`: a route with `title: 'roles.board'` sets `document.title` to `Beirat`, and to `Advisory board` after `use('en')`.
  - Story `LanguageFieldset` with the token provided as `['de', 'en']`: `play` clicks the English radio and expects `picked` once; axe runs through the story config. A second story with one offered language renders no radio (`play` asserts `queryByRole('radio')` is null).
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web test` and `pnpm --filter @wegweiser/web run test:stories`. Expected: FAIL.
- [ ] **Step 3: Implement** as in Interfaces; add the fieldset to `settings-page.html` and provide the title strategy and the applier initializer in `app.config.ts`.
- [ ] **Step 4: Run** the same commands. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): choose the language and translate page titles`.

### Task 8: Literal-text guard

**Files:**
- Create: `tools/test/no-literal-text.test.ts`, `tools/test/support/unmigrated.ts`
- Modify: `tools/package.json` (dev dependency `@angular/compiler: catalog:`)

**Interfaces:**
- Produces: `UNMIGRATED: readonly string[]`, repository-relative paths of the files that still hold literal text. Each migration task removes its files from it.

- [ ] **Step 1: Write the test** with three checks:
  - `'templates hold no literal text'`: for every `apps/web/src/app/**/*.html` not in `UNMIGRATED`, parse with `parseTemplate` from `@angular/compiler` and walk every node generically (any array or object with a `sourceSpan`, so control-flow blocks and `ng-template` are covered). A violation is a `Text` node whose trimmed value has a letter (`/\p{L}/u`), or a static attribute named `aria-label`, `aria-description`, `placeholder`, `title`, `alt` or `label` whose value has a letter. Interpolation-only text and punctuation-only text (`·`, `–`) pass.
  - `'code holds no German'`: for every `.ts` file under `apps/*/src` and `packages/shared/src` not in `UNMIGRATED` and not exempt, collect string and template literals with the TypeScript API (`ts.createSourceFile`). A violation is a literal with `ä ö ü Ä Ö Ü ß`, or with at least two words one of which is in `und oder nicht bitte ein eine für mit ist wird zum zur dem den`. Exempt: `packages/shared/src/i18n/messages/**`, `*.spec.ts`, `*.stories.ts`, `**/testing/**`, `apps/api/src/cli/**` and `apps/api/src/config.ts` (operator English), `apps/api/test/**`, `e2e/**`.
  - `'every unmigrated file still holds literal text'`: each `UNMIGRATED` entry must violate one of the two checks, so the list only shrinks.
- [ ] **Step 2: Run** `vp test run tools/test/no-literal-text.test.ts` with `UNMIGRATED = []`. Expected: FAIL with the list of offending files. Paste that list into `unmigrated.ts`, sorted, with a comment that Task 13 deletes it.
- [ ] **Step 3: Run again.** Expected: PASS. Review the list: files that only hold English or test text (a false positive) are exempted in the test instead, with the reason in a comment.
- [ ] **Step 4: Commit** `test(tools): forbid literal text outside the message catalog`.

### Task 9: Stories and unit tests in two languages

**Files:**
- Create: `apps/web/.storybook/translate.ts`
- Modify: `apps/web/.storybook/preview.ts`, `apps/web/vitest.storybook.config.ts`
- Test: the `LanguageFieldset` stories (Task 7) as the probe

**Interfaces:**
- Produces: `t(key: MessageKey, params?: MessageParams): string` in `#storybook/translate`, answering in the language of the running story project; `declare const __WG_LOCALE__: Locale` set per Vitest project.

- [ ] **Step 1: Write the failing check.** In `language-fieldset.stories.ts` the `play` assertion that reads the legend uses `t('settings.language.legend')`. Add a story `LegendInTheProjectLanguage` whose `play` expects `canvas.getByRole('group', { name: t('settings.language.legend') })`. In the English project this passes only when the page renders English.
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web run test:stories`. Expected: FAIL (`#storybook/translate` does not exist yet).
- [ ] **Step 3: Implement.**
  - `vitest.storybook.config.ts`: `storiesProject(theme, locale)` with `define: { __WG_LOCALE__: JSON.stringify(locale) }` and name `stories-${theme}-${locale}`; the projects are `light/de`, `dark/de`, `light/en` (contrast does not depend on the language, layout does; three runs, not four).
  - `preview.ts`: a `locale` global like `theme` (toolbar items `de`, `en`; the Vitest define when unset), and a loader that awaits `getTranslator(locale)` (fills the cache), writes `{ language: locale }` into `localStorage['wg.settings']`, and sets the module state of `translate.ts`. Stories then build `I18n` with the language synchronously (`peekTranslator`). Add a decorator `applicationConfig({ providers: [provideAppInitializer(() => inject(I18n).init())] })`.
- [ ] **Step 4: Run** the stories. Expected: PASS in all three projects.
- [ ] **Step 5: Commit** `test(web): run the stories in German and English`.

### Task 10: Migrate the shell, the pages, titles and the UI parts

**Files:**
- Create: `packages/shared/src/i18n/messages/{de,en}/{shell,pages,status,common}.ts`
- Modify: `apps/web/src/app/shell/{shell.html,shell.ts,nav-items.ts}`, `apps/web/src/app/pages/*.html`, `apps/web/src/app/app.routes.ts`, `apps/web/src/app/ui/{status.ts,status-chip.html,icon.html,weg-logo.html,passkey-name.ts}`, their specs and stories, `apps/api/src/identity/identity.controller.ts`, `apps/api/src/config.ts`, `packages/shared/src/api.ts` (remove `logoAlt`), `compose.yaml`, `.env.example`, README and docs that name `WEG_LOGO_ALT`, `apps/web/src/app/api/weg-identity.spec.ts`, `apps/api/test/{identity,config,invite-first-admin}.test.ts`
- Test: the guard of Task 8, `shell.spec.ts`, `shell.stories.ts`, `app.routes` spec

**Interfaces:**
- Produces: `NAV_ITEMS[].labelKey: MessageKey` (instead of `label`), `StatusMeta.labelKey: MessageKey`, route `title` values that are keys (`pages.title.overview` with the German text `Übersicht – WEGweiser`, …); `passkeyName(createdAt: Readonly<Date>, t: Translator, locale: Locale): string` using the key `common.passkeyName` (`Passkey vom {date}`, English `Passkey from {date}`). The identity response loses `logoAlt`; the shell builds the logo's alt text from the key `shell.logoAlt` with `{address}`.

- [ ] **Step 1: Remove these files from `UNMIGRATED`** (all of the list in this task's Files that appear there). Run `vp test run tools/test/no-literal-text.test.ts`. Expected: FAIL, naming the literals.
- [ ] **Step 2: Add the keys** to the German files with the current texts unchanged, and the English texts. Run `vp test run packages/shared`; the catalog guard passes only when both languages match.
- [ ] **Step 3: Write the route check:** `apps/web/src/app/app.routes.spec.ts`, `'every route title is a message key'` walks `routes` (children included) and expects each `title` to be a key of the German catalog.
- [ ] **Step 4: Migrate.** Templates use the `t` pipe; TypeScript uses `inject(I18n).translate`. Stories' `play` functions that query by German text use `t(...)` from `#storybook/translate`. Remove `logoAlt` end to end, search `WEG_LOGO_ALT` and `logoAlt` over the whole repository.
- [ ] **Step 5: Run** `vp test run`, `pnpm --filter @wegweiser/web test`, `pnpm --filter @wegweiser/web run test:stories`, `pnpm --filter @wegweiser/web run build`. Expected: PASS; the guard of Task 8 passes for the migrated files.
- [ ] **Step 6: Commit** `refactor(web): move the shell and the shared parts into the message catalog`.

### Task 11: Migrate the settings and security pages

**Files:**
- Create: `packages/shared/src/i18n/messages/{de,en}/security.ts`; extend `settings.ts`
- Modify: `apps/web/src/app/settings/{settings-page,security-page}.{ts,html}`, their specs and stories
- Test: the guard, the settings and security stories in three projects

**Interfaces:** Consumes everything above. Each theme and text-size label becomes a key (`settings.theme.system`, `settings.textSize.large`, …); the lists in `settings-page.ts` hold `labelKey`.

- [ ] **Step 1:** Remove `settings/*` entries from `UNMIGRATED`. Run the guard. Expected: FAIL.
- [ ] **Step 2:** Add German keys (text unchanged) and English texts; migrate templates and TypeScript; change `play` functions to `t(...)`. A text with a number or a date takes an ICU argument (`{count, plural, …}`, `{date}` through `formatBerlinDate(date, locale)`), never string concatenation.
- [ ] **Step 3: Run** the commands of Task 10 Step 5. Expected: PASS.
- [ ] **Step 4: Commit** `refactor(web): move the settings pages into the message catalog`.

### Task 12: Migrate the sign-in, invitation and setup pages

**Files:**
- Create: `packages/shared/src/i18n/messages/{de,en}/auth.ts`
- Modify: everything under `apps/web/src/app/auth/` that is in `UNMIGRATED` (the templates, `sign-in-page.ts`, `setup-page.ts`, `invitation-page.ts`, `password-setup.ts`, `sso-buttons.ts`, `problem-text.ts`), their specs and stories
- Test: the guard, `problem-text` spec, the auth stories in three projects

**Interfaces:**
- Produces: `problemText(code: AuthErrorCode, t: Translator): string`, `setupProblemText(code, hasPassword, t)` and `LINK_FAILED_TEXT` become keys (`auth.problem.<code>`, `auth.problem.linkFailed`, `auth.setup.sessionExpired`, …); the texts keep avoiding the address, as today (no `form` select in them).

- [ ] **Step 1:** Remove the auth entries from `UNMIGRATED`; run the guard. Expected: FAIL.
- [ ] **Step 2:** Add keys and English texts; migrate; the spec of `problem-text` asserts every `AuthErrorCode` has a key in both languages (`'every error code has a text in every language'`). The lockout text takes `{minutes}` from `SECOND_FACTOR_LOCKOUT`. `play` functions use `t(...)`.
- [ ] **Step 3: Run** the commands of Task 10 Step 5. Expected: PASS.
- [ ] **Step 4: Commit** `refactor(web): move the sign-in and setup pages into the message catalog`.

### Task 13: Migrate the people pages, add the language to the invitation, finish the guard

**Files:**
- Create: `packages/shared/src/i18n/messages/{de,en}/people.ts`
- Modify: `apps/web/src/app/people/*` (templates, `people-problem-text.ts`, `person-status.ts`, `person-dialog.{ts,html}`, specs, stories), `packages/shared/src/roles.ts` (remove `ROLE_LABELS`), `packages/shared/src/access.ts` (its labels become keys), `apps/web/src/app/people/people-api.ts` (the invite body carries `locale`)
- Delete: `tools/test/support/unmigrated.ts` and the allow-list logic of the guard
- Test: the guard (now without an allow-list), `person-dialog.stories.ts`

**Interfaces:**
- Produces: the invitation dialog shows `LanguageFieldset` (when two or more languages are offered) and sends `locale` in `InviteRequest`; with one offered language it sends none (the server defaults to German). `roleLabelKey(role: Role): MessageKey` in `packages/shared/src/roles.ts` replaces `ROLE_LABELS`.

- [ ] **Step 1:** Empty `UNMIGRATED` (remove the remaining people, roles and access entries). Run the guard. Expected: FAIL.
- [ ] **Step 2: Write the dialog stories first:** `'invite sends the picked language'` (token `['de','en']`, pick English, submit, the fake API got `locale: 'en'`) and `'invite sends no language when only German is offered'`.
- [ ] **Step 3:** Migrate texts; replace `ROLE_LABELS` users with `roleLabelKey`; the roles and access keys already exist (Task 2) or are added here. The people page and the link panel show the expiry through `formatBerlinDate(date, i18n.locale())`.
- [ ] **Step 4:** Delete `unmigrated.ts` and the allow-list parts of the guard (the third check goes away, the first two stay with an empty exemption list apart from the paths named in Task 8). Run the guard. Expected: PASS with no allow-list.
- [ ] **Step 5: Run** the commands of Task 10 Step 5, plus `pnpm run ci`. Expected: PASS.
- [ ] **Step 6: Commit** `refactor(web): move the people pages into the message catalog and invite in a language`.

### Task 14: End-to-end in English

**Files:**
- Create: `e2e/tests/language.spec.ts`
- Modify: `e2e/support/people.ts` (`NewPerson.locale?: Locale`, sent by `invitePerson`)

- [ ] **Step 1: Write the tests** (they run in `desktop` and `phone`):
  - `'the sign-in page speaks English when English is stored'` (`SIGNED_OUT`; `addInitScript` stores `{"language":"en"}` in `wg.settings`): `html[lang="en"]` is present, the level-1 heading is `Sign in`, axe finds nothing in light and dark (use the helper `a11y.spec.ts` uses).
  - `'a person invited in English sees the app in English'`: the admin invites a person with `locale: 'en'` through `invitePerson`; a `newPersonContext` accepts the link and sets up a passkey (`acceptInvitation`, `setUpPasskey`); the shell shows `Overview` in the navigation and `html[lang="en"]`; axe finds nothing in light and dark; the person's `GET /api/me` says `en`.
  - `'the sign-in page ignores a language the app does not know'` (`{"language":"xx"}`): `html[lang="de"]` and the German heading.
- [ ] **Step 2:** `docker compose down -v`, then `pnpm --filter @wegweiser/e2e run test:e2e`. Expected: PASS. The existing German tests stay unchanged and must still pass. To see the English tests fail for the right reason, run them once with the `language` branch of `I18n.init` stubbed out and revert.
- [ ] **Step 3: Commit** `test(e2e): cover the app in English`.

### Task 15: Rules and docs

**Files:**
- Create: `docs/agents/i18n.md`
- Modify: `AGENTS.md` (the Language section and one pointer line), `docs/agents/ui.md`, `docs/agents/testing.md`, `docs/superpowers/specs/2026-12-01-wegweiser-design.md` (§4 "Sprache", §7 "Texte folgen der Rolle"), `docs/superpowers/specs/2026-12-17-multilingual-design.md` (the two deviations), `.cspell.json` or `.codebook.toml` if the prose check asks

- [ ] **Step 1: Write `docs/agents/i18n.md`:** how to add a text (key in `messages/de/<namespace>.ts` first, then every other language; `t` pipe in templates, `I18n.translate` in code; ICU for plurals, dates and the `form` select), how to add a language (new `messages/<locale>/` folder, `LOCALES`, `LOCALE_NAMES`, `OFFERED_LOCALES`, a migration for the `users_locale_check` constraint, a reviewed translation), and the two guards. Keep it short.
- [ ] **Step 2:** `AGENTS.md`: replace "All user-facing text is German" by "Visible text is a message key; German is the source language. Address by role: …" and add a pointer line "Read docs/agents/i18n.md when you add or change visible text." No other change; `AGENTS.md` stays small. `ui.md` gets one line pointing to `i18n.md`; `testing.md` gets the catalog guard, the literal-text guard and the three story projects.
- [ ] **Step 3:** Update the main design (§4, §7) and the two deviations of the multilingual design.
- [ ] **Step 4: Run** `pnpm cspell` and `vp check`. Expected: PASS.
- [ ] **Step 5: Commit** `docs: describe the multilingual rules`.

## Self-review

- **Spec coverage:** language per person, set at invitation and changeable (Tasks 4, 7, 13); German default and fallback (2, 6); browser-side switch without reload (6, 7); API and mail (4, 5); `Intl` formats (1, 11, 13); written content untouched (constraints); tests for missing keys (3, 8), two languages in stories and Playwright (9, 14); layout and accessibility (constraints, 14); docs (15). The `Content-Language` header is dropped on purpose (Deviations).
- **Type consistency:** `Locale`, `MessageKey`, `MessageParams` and `Translator` come from Tasks 1 and 2; `I18n.translate`, `use`, `setForm`, `init` from Task 6 are what Tasks 7 to 13 call; `OFFERED_LOCALES_TOKEN` and `LanguageFieldset` from Task 7 are used in Tasks 9 and 13.
- **Proportion:** the plan leaves the texts themselves to the tasks that move them; each migration task is checked by the guards, not by a list of keys here.
