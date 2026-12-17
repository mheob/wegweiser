# Multilingual App – Design

Status: 2026-12-17. Written in a brainstorming with Alex. Points marked **(Alex)** are Alex's decisions; everything else is the builder's call and can be corrected when Alex reviews this document. The main design is `2026-12-01-wegweiser-design.md` (the spec). This document changes its section 4 ("Sprache") and section 7 ("Texte folgen der Rolle") and the language rule in `AGENTS.md`, which today say: all user-facing text is German.

## 1. Intent

Alex's new requirement (2026-12-17): the app must be multilingual **(Alex)**. Today every visible text is hard-coded German, `<html lang="de">` is fixed, and there is no translation setup. Stage 1a is merged and holds few texts; plans 1b and 1c are written but not built. Adding the language ground now is cheapest: later stages only add their texts to it.

Not yet known: which languages and who needs them. See §6.

## 2. Goals, non-goals, anti-goals

**Goals**
- Every person has a language. The admin sets it when inviting the person; the person changes it in the settings **(Alex)**.
- All texts the app produces are translatable and show in the person's language: interface, page titles, validation and API error messages, e-mails.
- German stays the default and the fallback.
- Dates, numbers and amounts are formatted for the language. Deadlines stay concrete dates (spec §7), and times stay in `Europe/Berlin`.
- A missing translation is found by a test, not by a user.

**Non-goals**
- Translating what people write: tasks, comments, minutes, resolutions, file names. They stay as written **(Alex)**.
- Translating documents that already exist, or generating minutes and invitations in several languages (those PDFs are version 2).
- Automatic machine translation.
- Right-to-left languages (until one is named, see §6).

**Anti-goals**
- Texts in code instead of translation files, so the next stage has to be reworked again.
- A wrong or missing text for people who are older and not used to the app. A visible fallback to German is better than an empty field or a raw key.
- External services (translation platforms, CDNs for language files, font services): GDPR (`docs/agents/ui.md`).

## 3. Approaches

1. **One build per language** (Angular's built-in i18n with `@angular/localize`). Compile-time and fast, but the SPA is served per language, switching means a reload on another path, and each language doubles build, test and Docker work. The Vercel function and the Docker image would need routing by language. Rejected: too much operating weight for a budget and maintenance limit of one person.
2. **Translation files loaded in the browser at run time, switching without a reload** (a runtime i18n library for Angular). One build, one deployment. The cost is a small runtime and the discipline of keys. Recommended and chosen **(Alex, "passt")**.
3. **Own minimal solution** (a signal with a dictionary). Smallest dependency, but pluralization, ICU formats and tooling would be rebuilt by hand. Rejected.

The library inside approach 2 (for example Transloco or ngx-translate, or Angular's runtime `$localize`) is the builder's call. It must support ICU plurals, lazy loading of language files, typed keys or a key check in CI, and work with zoneless Angular and signals.

## 4. Decisions

1. **Language per person.** A `locale` is stored on the user, set at invitation by the admin and changeable in the settings. For the sign-in page (no user yet) it follows the browser language, with a switch on the page. If the language is not supported, German applies.
2. **Source of truth.** One translation file per language, shared by the web app and the API in `packages/shared`, so keys and texts are written once. German is the source language. The API returns error *codes*; the web app shows the text. The API translates only what leaves the API as a finished text: the e-mails. (`Content-Language` on responses was dropped, see §8.)
3. **Interface.** Switching happens in the browser without reload. `<html lang>` follows the language. Page titles and `aria` labels are translated like every other text.
4. **E-mails.** Subject and body are rendered in the recipient's language. The e-mail templates use the same translation files and the same keys.
5. **Formats.** `Intl` for dates, numbers and amounts, with the person's locale. The date helpers of plans 1b and 1c (`formatBerlinDate`) take the locale and keep `Europe/Berlin`.
6. **Tone by role.** German keeps "du" for Beirat and "Sie" for HV, owners and guests. In other languages the same keys can carry different texts by role where the language has the distinction; if not, the text is the same for every role. The role is chosen by the key's variant, not by `if` in components.
7. **Retention and history.** Audit entries store codes and values, not translated text, so a person with another language reads the history in their own language.
8. **Tests.**
   - A check in CI fails when a key is missing, unused or has different placeholders in any language.
   - Component stories and Playwright run in German and in one more language; accessibility checks run in both.
   - Unit tests for the language choice (user, browser, fallback) and for the formats.
9. **Layout.** Longer texts must fit: no fixed widths for labels and buttons; the 44 px targets and the text sizes in `docs/agents/ui.md` stay.
10. **Docs.** `AGENTS.md` and `docs/agents/ui.md` get the new rule: no text in code, every visible text is a key; the German source file is the one to write. `docs/agents/testing.md` gets the translation check.

## 5. Effect on the plans

- **New plan, before 1b:** the language ground: translation setup, key check, language switch in the settings, `<html lang>`, move of the existing 1a texts into the German file, shared file layout, tests for the choice and for the formats. It adds the `locale` setting in the browser (storage like the theme) and prepares the server side.
- **Plan 1b:** the user gets a `locale` (invitation form, settings, profile); the sign-in and invitation pages use keys; error codes instead of texts in the API.
- **Plan 1c:** mail templates use the translation files and the recipient's language; the notification digest groups texts by language; history entries store codes (decision 7); date helpers take the locale.
- Later stages: each adds its keys with its screens; reviews check this like the accessibility rules.

## 6. Open

- **Which languages, and who needs them.** Not answered yet. The ground is built for any number of languages with German as the source. Until Alex names the languages, the test language is English and only German is delivered to users. Alex names the first extra language and who reads it before it ships; the translation itself needs a human or a reviewed translation, because the app deals with rights and money.
- Whether other roles than the Beirat need to read other languages (HV, owners later) is part of that answer and decides how much of the mail and, in version 2, PDF output must be translated.

## 7. Left to the builder

- Library and file format (JSON, ICU). Decided in the plan: `intl-messageformat` (ICU), see §8. The catalog is typed TypeScript files per namespace, not JSON.
- How shared files are loaded in the API and in the web app.
- Naming of keys, namespaces per feature.
- Whether the browser language detection uses `Accept-Language` on the server or `navigator.languages` in the SPA.

## 8. Deviations made in the plan

- **Library:** `intl-messageformat` with a thin Angular wrapper, shared by the web app and the API, instead of Transloco, ngx-translate or `$localize` (the examples in §3). The API renders the e-mails from the same catalog, and a second formatter there could differ from the web one on plurals and `select`.
- **`Content-Language`:** not built. §4 (decision 2) listed it on API responses, but they carry only codes, never translated text, so there is nothing to label.
- **No language switch on the sign-in page:** not built. §4 (decision 1) said the signed-out pages follow the browser language "with a switch on the page". Only the settings page and the invitation dialog carry `LanguageFieldset`. While `OFFERED_LOCALES` is `['de']` this changes nothing, since there is no choice to make. A person invited in English also sees the invitation page in the browser language until the first sign-in. Whether the signed-out pages get a switch is a product decision for Alex, to be taken when a second language is offered.
- **No CI check for an unused message key:** not built. §4 (decision 8) asked for a check that fails on a key that is missing, unused or has different placeholders. The catalog guard (`packages/shared/test/messages.test.ts`) checks missing and extra keys and the arguments only. Some keys are used dynamically (`roles.${role}`, `mail.access.${purpose}.*`, `access.level.*`), so a plain text search for unused keys would raise false alarms.
