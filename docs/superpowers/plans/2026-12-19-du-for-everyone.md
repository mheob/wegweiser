# Du for Everyone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** WEGweiser says "du" to everyone, in the app and in its mails. The role-based form of address is gone from code, API contract and docs, so it cannot come back through a side door.

**Architecture:** The German catalog holds one du text per key; no message has a `form` argument, and the catalog guard fails on `form` and on the formal address. The mechanism is then removed from the outside in: the API mails, the web app, last the `/me` field and `formOfAddress()` in `packages/shared`. A message without a select ignores a `form` value, so every commit builds and passes.

**Tech Stack:** What exists: Angular SPA, NestJS API, `packages/shared` (zod/mini, `intl-messageformat`), Vitest through `vite-plus/test`, Storybook, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-19-corporate-design-update-design.md` (part 2). Issue: #113, epic #111.

**Choices beyond the spec:**
- `accessMail` and plan 1c's `notificationMail` lose their `roles` input: it served only the address.
- 14 of the 15 texts are their du branch verbatim; `security.passkeyDialog.text` also takes the quotes of the tone rules, »{name}« instead of „{name}“ (the only quotes in the catalog).
- The guard bans the capitalized formal words (`Sie`, `Ihnen`, `Ihr`, `Ihre…`) anywhere in German: a sentence about a thing does not start with "Sie", a sentence to several people does not start with "Ihr" (write "Bitte plant …", as the tone rules do).
- The access mails keep `Viele Grüße` / `WEGweiser`: "Euer Verwaltungsbeirat" closes notices to several people, which the app does not send yet.

## Global Constraints

- **Address:** one person is "du", several people are "ihr"/"euer"; Beirat, HV, owners and guests alike; there is no "Sie" (Alex, 2026-12-13).
- **One version:** every text has one version. A text differs only where a role sees or does something else, and then it is its own key; no `form` select, no role check that picks a wording.
- **Removed, not set to du** (design approach (a)): `FormOfAddress`, `formOfAddress()`, `formOfAddressSchema`, `MeResponse.formOfAddress`, `I18n.setForm`, the `form` value `translate` fills, `SessionStore.address`, `FakeSession.address`.
- **Texts:** the 15 messages with `{form, select, …}` become du; texts that avoid the address stay (design call 9); English does not change. Tone per `design/30-Tonalitaet.md`: short sentences, active verbs, no "Hey", no emojis, quotes »so«.
- **Mail greeting:** `Hallo {name},`.
- **Plans:** 1a, 1b and the multilingual ground stay as they are (built, historical); plan 1c and its design change, because 1c is not built.
- **Scope:** no shell or layout change (part 3), no new message keys.
- **Repo rules:** test imports from `vite-plus/test`; invented people only (Erika Beispiel, Max Muster, Paula Probe, `@example.org`); a changeset for the user-visible change; Conventional Commits through the `commit-and-pr` skill; `pnpm run gen` once on a fresh checkout before the tests.

## Review Focus

Failure modes the spec implies but a task's happy path would not show, most likely first. Each has a test in the task named.

1. A German text keeps the formal address outside a `form` select (a plain "Sie", "Ihnen", a capitalized "Ihr…"), now or in a later text such as the 1c notifications. → Task 1 (`addressFindings` over the German catalog, with self-tests).
2. A person outside the Beirat still gets the old form through a path that fills it in: the mail greeting, or the `Sie` default of `I18n` before sign-in. → Task 1 (Max Muster's invitation and reset mails, the reset mail in `users.test.ts`, `security-page.spec.ts` with `ADMIN_ME`, `'speaks du before anyone signs in'`) and Task 3 (`'fills in no form of address'`).
3. `/me` still sends `formOfAddress` while every test passes, because `meResponseSchema.parse` drops unknown keys. → Task 4 asserts on the raw body.
4. A translation drops an argument unnoticed, because the `form` exemption of the catalog guard stays or hides more than `form`. → Task 1 (`'flags a language that leaves out a select'`).
5. The literal-text guard still lets `'Sie'` pass as a machine value. → Task 5.

## File structure

No new source file. Deleted: `packages/shared/src/address.ts`, `packages/shared/test/address.test.ts`. New: `.changeset/du-for-everyone.md`. The address guard lives in the catalog check, `packages/shared/test/messages.test.ts`. `apps/web/src/app/auth/testing/stub-session-store.ts` has no address and stays.

---

### Task 1: One du text per message, guarded

**Files:**
- Modify: `packages/shared/src/i18n/messages/de/{auth,mail,security,settings}.ts` (15 messages, file comments), `packages/shared/src/i18n/messages/de/people.ts` (file comment), `AGENTS.md`, `docs/agents/i18n.md`, `docs/agents/testing.md`
- Create: `.changeset/du-for-everyone.md`
- Test: `packages/shared/test/messages.test.ts`, `apps/api/test/access-mails.test.ts`, `apps/api/test/users.test.ts`, `apps/web/src/app/settings/security-page.spec.ts`, `apps/web/src/app/i18n/i18n.spec.ts`, `e2e/tests/invitation-passkey.spec.ts` (role comments also in `e2e/tests/password-totp.spec.ts`, `e2e/tests/auth.setup.ts`)

**Interfaces:**
- Produces: `addressFindings(messages: Catalog): string[]` in `messages.test.ts`, in catalog order: `"<key>: form"` for a message with a `form` argument (`argumentsOf`), then `"<key>: <word>"` for each match of `/\b(?:Sie|Ihnen|Ihre[mnrs]?|Ihr)\b/gu` in reading order.
- Removes: `FORM_ARGUMENT` and its exemption in `argumentDifferences`.

- [ ] **Step 1: Write the failing tests.**

```ts
// messages.test.ts, describe('the message catalog')
it('no German message addresses anyone with Sie', async () => {
	expect(addressFindings(await loadMessages(DEFAULT_LOCALE))).toStrictEqual([]);
});
// describe('the catalog guard itself'); replaces 'lets a language leave out the form select only'
it('flags a language that leaves out a select', () => {
	expect(
		argumentDifferences({ 'x.y': 'c' }, { 'x.y': '{form, select, du {a} other {b}}' }),
	).toHaveLength(1);
});
it('finds the formal address and a form argument', () => {
	expect(
		addressFindings({
			'x.a': 'Wie möchten Sie sich anmelden?',
			'x.b': 'Ihr Zugang ist eingerichtet.',
			'x.c': 'Wir schicken Ihnen einen Link für Ihre Anmeldung.',
			'x.d': '{form, select, du {dein} other {dein}} Zugang',
		}),
	).toStrictEqual(['x.a: Sie', 'x.b: Ihr', 'x.c: Ihnen', 'x.c: Ihre', 'x.d: form']);
});
it('passes du, ihr and words that only begin like the formal address', () => {
	expect(
		addressFindings({
			'x.a': 'Wie möchtest du dich anmelden?',
			'x.b': 'Der Vorgang wartet auf eure Rückmeldungen.',
			'x.c': 'Bitte plant die Termine, ihr findet sie im Plan.',
			'x.d': 'Siedlung und Ihringen',
		}),
	).toStrictEqual([]);
});
```

  - `access-mails.test.ts`: `'addresses the property management with Sie'` becomes `'addresses the property management with du'` and expects `Hallo Max Muster,` and `Über diesen Link richtest du deinen Zugang ein:`. `MANAGEMENT_RESET` becomes `RESET`: `Hallo Max Muster,` and `für deinen Zugang zu WEGweiser gibt es einen neuen Link. Über ihn richtest du deine Anmeldung neu ein:`.
  - `users.test.ts`, `'mails the reset link when mail is on'`: `expect(sender.sent[0].text).toMatch(/^Hallo /u)`, comment `Everyone is addressed with du.`
  - `security-page.spec.ts`: `'addresses the board with du and everyone else with Sie'` becomes `'speaks du to a person outside the Beirat'`: `provideFakeSession(ADMIN_ME)`, no `setForm`, `expect(hint()).toBe('Es ist nur ein Zugang eingerichtet. Mit einem zweiten kommst du auch hinein, wenn ein Gerät verloren geht.')`.
  - `i18n.spec.ts`: `it('speaks du before anyone signs in', ...)` with `expect(createI18n().translate('auth.setup.lead')).toBe('Wie möchtest du dich künftig anmelden?')`.
  - `invitation-passkey.spec.ts`: the HV person sees `Wie möchtest du dich künftig anmelden?`. Drop the role comments ("Sie", "Beirat: du", "…: du") there and in the two other e2e files.
- [ ] **Step 2: Run** `vp test run packages/shared apps/api/test/access-mails.test.ts apps/api/test/users.test.ts` and `pnpm --filter @wegweiser/web test`. Expected: FAIL: the guard and the argument check list the 15 keys, the mail and page tests get the Sie text.
- [ ] **Step 3: Implement.** Each of the 15 messages becomes its current `du` branch without the select; `security.passkeyDialog.text` becomes `Der Passkey »{name}« wird entfernt. Du kannst dich damit danach nicht mehr anmelden.`; both mail greetings are `Hallo {name},`. The file comments of `auth.ts`, `mail.ts`, `security.ts` and `settings.ts` lose the `form` sentence; `people.ts` ends "They avoid the address." In `messages.test.ts` remove `FORM_ARGUMENT`, the exemption and its doc sentence, and add `addressFindings` with a doc comment on why the capitalized words mean only the formal address here (Choices).
- [ ] **Step 4: Docs.**
  - `AGENTS.md`: the address sentence becomes `Everyone is addressed with "du", several people with "ihr"; there is no "Sie".` Nothing else changes.
  - `docs/agents/i18n.md`, rule 4 becomes: every text has one version; German says "du" to one person and "ihr" to several, never "Sie" (the catalog guard fails on `Sie`, `Ihnen`, a capitalized `Ihr…` and a `form` argument); tone per `design/30-Tonalitaet.md`; where a role sees or does something else, that text gets its own key and the code picks the key.
  - `docs/agents/testing.md`, catalog guard: replace "(a language may leave out the `form` select)" with "and no German message uses the formal address or a `form` argument".
- [ ] **Step 5: Changeset** `.changeset/du-for-everyone.md`: `'@wegweiser/api': minor`, `'@wegweiser/web': minor`, text `Address everyone with du, in the app and in the access mails`.
- [ ] **Step 6: Run** the commands of Step 2, `pnpm --filter @wegweiser/web run test:stories`, `vp check` and `pnpm cspell`. Expected: PASS (stories still pass `form`, which no message reads now). The e2e change runs in Task 7.
- [ ] **Step 7: Commit** `feat: address everyone with du`.

### Task 2: Access mails without a form of address

**Files:**
- Modify: `apps/api/src/mail/access-mails.ts`, `apps/api/src/users/users.service.ts` (`Recipient`)
- Test: `apps/api/test/access-mails.test.ts`

**Interfaces:**
- Produces: `accessMail(input: Readonly<AccessMailInput>): Promise<Omit<OutgoingMail, 'to'>>` with `AccessMailInput { name: string; locale: Locale; link: string; expiresAt: Readonly<Date>; purpose: 'invite' | 'reset' }`.
- Removes: `roles` from `AccessMailInput` and from `Recipient`; the `form` value and the imports of `formOfAddress` and `Role` in `access-mails.ts`.

- [ ] **Step 1: Change the tests.** Drop `roles` from every `accessMail` call. Delete the tests that differ only by roles: `'addresses the property management with du'`, `'addresses a person with the board role among others with du'`, `'uses the reset wording with du for the board'`, `'writes the English invitation the same for every role'`.
- [ ] **Step 2: Run** `vp test run apps/api/test/access-mails.test.ts`. Expected: FAIL (`formOfAddress` reads `roles` of `undefined`).
- [ ] **Step 3: Implement** as in Interfaces; `greeting` and `intro` get `{ name: input.name }` and nothing.
- [ ] **Step 4: Run** `vp test run apps/api/test/access-mails.test.ts apps/api/test/users.test.ts` and `vp check`. Expected: PASS.
- [ ] **Step 5: Commit** `refactor(api): drop the form of address from mails`.

### Task 3: The web app without a form of address

**Files:**
- Modify: `apps/web/src/app/i18n/i18n.ts`, `apps/web/src/app/i18n/locale-applier.ts`, `apps/web/src/app/auth/session-store.ts`, `apps/web/src/app/auth/testing/fake-session-store.ts`, `apps/web/src/app/app.config.ts` and `apps/web/src/app/auth/problem-text.ts` (comments), `apps/web/.storybook/translate.ts`, `apps/web/src/app/i18n/testing/switch-language.ts`, `apps/web/src/app/auth/{setup-page,totp-enrollment}.stories.ts`, `apps/web/src/app/settings/security-page.stories.ts`
- Test: `apps/web/src/app/i18n/i18n.spec.ts`, `apps/web/src/app/i18n/locale-applier.spec.ts`, `apps/web/src/app/auth/session-store.spec.ts`

**Interfaces:**
- Removes: `I18n.setForm`, `formSignal`, the `form` default in `I18n.translate`; `SessionStore.address`, `FakeSession.address`; the address `effect` of `LocaleApplier`.
- Unchanged signatures: `I18n.translate(key: MessageKey, params?: MessageParams): string` and `t(key: MessageKey, params?: MessageParams): string` (`#storybook/translate`) pass `params` as given.

- [ ] **Step 1: Change the specs.** In `i18n.spec.ts`, `'adds the form of address'` becomes:

```ts
it('fills in no form of address', async () => {
	const messages = { [BOARD]: '{form, select, du {du} Sie {Sie} other {keine}}' };
	const i18n = createI18n(vi.fn<Loader>().mockResolvedValue(createTranslator('de', messages)));
	await i18n.use('de');

	expect(i18n.translate(BOARD)).toBe('keine');
});
```

  In `locale-applier.spec.ts` delete `'takes over the form of address of the person'` and `'goes back to Sie when signed out'`; the first test becomes `'applies the language of the signed-in person'` without the `setForm` spy. In `session-store.spec.ts` drop the two `address()` expectations.
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web test`. Expected: FAIL (`'Sie'` instead of `'keine'`).
- [ ] **Step 3: Implement.** `translate` returns `this.translatorSignal()(key, params)`; its doc says it updates when the language changes. `LocaleApplier` keeps only the language part; its doc and the comment in `app.config.ts` say "the language of the signed-in person". `problem-text.ts`: "The texts avoid the address." `translate.ts`: `t` returns `story().translator(key, params)`, its doc loses the `Sie` sentence; `switch-language.ts` calls `translate(headingKey)`. In the three stories remove the `DU` constants and their uses, the `provideAppInitializer` that only calls `setForm` (with its comment and the imports it leaves unused), and the "addressed with du/Sie" comments (`BOARD_SETUP`, `MANAGEMENT_SETUP`, `ShowsSecret`).
- [ ] **Step 4: Run** `pnpm --filter @wegweiser/web test`, `pnpm --filter @wegweiser/web run test:stories` and `vp check`. Expected: PASS.
- [ ] **Step 5: Commit** `refactor(web): drop the form of address`.

### Task 4: The `/me` contract without a form of address

**Files:**
- Delete: `packages/shared/src/address.ts`, `packages/shared/test/address.test.ts`
- Modify: `packages/shared/src/index.ts`, `packages/shared/src/auth-api.ts`, `apps/api/src/auth/me.controller.ts`, `apps/web/src/app/auth/testing/example-people.ts`, `apps/web/src/app/auth/setup-page.stories.ts` (`MANAGEMENT_SETUP`)
- Test: `packages/shared/test/auth-api.test.ts`, `packages/shared/test/translator.test.ts`, `apps/api/test/me.test.ts`

**Interfaces:**
- Produces: `meResponseSchema` = `{ email, id, locale, methods, name, permissions, roles, setupComplete }`; a stray key is dropped on parse (zod's default).
- Removes: `type FormOfAddress`, `formOfAddress(roles)`, `formOfAddressSchema`, `MeResponse.formOfAddress`.

- [ ] **Step 1: Write the failing tests.**
  - `me.test.ts`, `'describes the signed-in person'`: the expected object loses `formOfAddress`, plus `expect(res.body).not.toHaveProperty('formOfAddress')`. `'addresses the property management with Sie'` becomes `'sends no form of address to the property management either'`: `expect(res.body).not.toHaveProperty('formOfAddress')` and `toMatchObject({ permissions: ['amounts.read'], roles: ['property_management'] })` on the parsed body.
  - `auth-api.test.ts`: `me` loses `formOfAddress`; add `expect(meResponseSchema.parse({ ...me, formOfAddress: 'du' })).toStrictEqual(me)`.
  - `translator.test.ts`: `'picks the du or Sie variant'` becomes `'picks a select branch'` with `'{kind, select, task {die Aufgabe} other {den Vorgang}}'`: `{ kind: 'task' }` gives `die Aufgabe`, `{ kind: 'plan' }` gives `den Vorgang`.
- [ ] **Step 2: Run** `vp test run packages/shared apps/api/test/me.test.ts`. Expected: FAIL (the schema still requires the field, the body still has it).
- [ ] **Step 3: Implement** as in Interfaces: delete both files and the `#/address` export, the schema field and `formOfAddressSchema`, the field and import in `me.controller.ts`, `formOfAddress` in `BOARD_ME`, `ADMIN_ME` and `MANAGEMENT_SETUP`.
- [ ] **Step 4: Run** `vp test run`, `pnpm --filter @wegweiser/web test`, `pnpm --filter @wegweiser/web run test:stories`, `vp check`. Expected: PASS.
- [ ] **Step 5: Commit** `refactor: drop formOfAddress from the me response`.

### Task 5: `Sie` is text for the literal-text guard

**Files:**
- Modify: `tools/test/support/literal-text.ts`
- Test: `tools/test/no-literal-text.test.ts`

**Interfaces:** Removes `MACHINE_VALUES`; `readsAsText(text)` keeps its other checks.

- [ ] **Step 1: Write the failing test** and drop the `'Sie'` samples from the passing cases (the machine-value `it.each`, the binding `x === 'Sie'`, `function g`):

```ts
it('flags Sie, which is no machine value', () => {
	expect(templateFindings('<input type="radio" value="Sie" />')).toHaveLength(1);
	expect(codeFindings(`function g() { return 'Sie'; }`)).toHaveLength(1);
});
```

- [ ] **Step 2: Run** `vp test run tools/test/no-literal-text.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement:** delete `MACHINE_VALUES` and its use in `readsAsText`.
- [ ] **Step 4: Run** `vp test run tools` (the guard over the whole repository included) and `vp check`. Expected: PASS.
- [ ] **Step 5: Commit** `test: treat Sie as text in the literal-text guard`.

### Task 6: The designs and plan 1c in du

**Files:**
- Modify: `docs/superpowers/specs/2026-12-01-wegweiser-design.md`, `docs/superpowers/specs/2026-12-17-multilingual-design.md`, `docs/superpowers/specs/2026-12-16-stage-1c-history-notifications-scheduling-design.md`, `docs/superpowers/plans/2026-12-16-stage-1c-history-notifications-scheduling.md`

- [ ] **Step 1: Main design** (German). §4 "Sprache": "Anrede nach Rolle (…)" becomes `Alle werden geduzt (Beirat, HV, Eigentümer, Gäste), mehrere Personen mit „ihr“; ein Sie gibt es nicht (Corporate Design, 13.12.2026), siehe design/30-Tonalitaet.md.` §7 "Texte": `Texte gibt es in einer Fassung, per Du, nach der Tonalität des Design-Systems; wo eine Rolle etwas anderes sieht oder tut, hat der Text einen eigenen Schlüssel.` (the rest of the line stays). §11, the `AGENTS.md` line: "Tonalität nach Rolle" becomes "Tonalität (Du für alle)".
- [ ] **Step 2: Multilingual design**, rule 6 becomes `**One tone.** German says "du" to everyone and "ihr" to several people; there is no "Sie" (Alex, 2026-12-13, corporate design). Every text has one version; where a role sees or does something else, that text has its own key. A later language that needs a formal form gets its own design.`
- [ ] **Step 3: Stage 1c design:** drop "the address from `formOfAddress(roles)`" from the 1b rules; the text line says everyone is addressed with "du", several people with "ihr"; "Kinds": a German subject and text in du; the multilingual line drops "next to the address (du or Sie)".
- [ ] **Step 4: Plan 1c:** "Address" constraint: every mail says du, greeting `Hallo {name},`; "Language" drops "like the address"; the `form` select rule becomes the one-version rule; Task 4 Consumes drops `formOfAddress`; `render` context is `{ t: Translator; locale: Locale }`; the `roles.changed` table loses the Address column and the Sie row, and "(no address variant)" goes; `notificationMail` loses `roles`; the greeting is `Hallo {name},`; the footer table keeps the two du rows without the Address column; the test `"an immediate mail to the board uses du"` becomes `"an immediate mail uses du"`, `"an immediate mail to the management uses Sie"` goes, the subject test runs "for every kind"; Task 6 says "The name comes from the recipient's current row" and expects the subject `Deine Rollen in WEGweiser wurden geändert` for Max.
- [ ] **Step 5: Check.** `grep -nE 'formOfAddress|FormOfAddress|form, select|Guten Tag|Ihre Rollen|Sie bekommen|Du/Sie|with "Sie"|"Sie" for|du or Sie|Anrede nach Rolle|Tonalität nach Rolle|uses Sie|both addresses|address variant|like the address'` over the four files gives no output. `pnpm cspell` passes (a new German word goes into `.cspell.json`, then `pnpm cspell:sync`).
- [ ] **Step 6: Commit** `docs: write stage 1c and the designs in du`.

### Task 7: Full check

- [ ] **Step 1:** `grep -rnE 'formOfAddress|FormOfAddress|setForm|Guten Tag' apps/api/src apps/api/test apps/web/src apps/web/.storybook packages/shared/src packages/shared/test e2e/tests e2e/support tools` gives no output.
- [ ] **Step 2:** `docker compose down -v`, then `pnpm run ci`. Expected: PASS, the e2e invitation of the HV person with `Wie möchtest du dich künftig anmelden?` included. A fix goes into the task it belongs to, with its own commit.

## Self-review

- **Spec coverage:** shared package and `/me` (Task 4), access mails in du with `Hallo {name},` (1, 2), web app (3), the 15 messages and their comments (1), `AGENTS.md`, `i18n.md`, `testing.md` (1), main, multilingual and 1c designs and plan 1c (6). The anti-goal "side door" is held by the guards (1, 5), the raw `/me` check (4) and `translate` filling nothing (3).
- **Type consistency:** `AccessMailInput` without `roles` (2) fits `Recipient`; `MeResponse` without `formOfAddress` (4) is what `example-people.ts` and `MANAGEMENT_SETUP` build after Task 3 stopped reading it; `I18n.translate` and `t` keep their signatures (3); `addressFindings` and `argumentDifferences` take `Catalog` (1).
- **Proportion:** the removals are checked by the type checker and one grep, not by new tests. New tests only where the old behavior could survive unseen: the two guards, the raw `/me` body, `translate` without a default.
