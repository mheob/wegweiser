# Help: guides, terms and hints

Read this when you add or change a feature people see. The design is `docs/superpowers/specs/2026-12-19-help-area-design.md`; the registry is `packages/shared/src/help/registry.ts`, the texts are in the `help` namespace of the catalog (`packages/shared/src/i18n/messages/{de,en}/help.ts`).

## Rules

- **Every feature people see brings its help in the same pull request:** a guide for what a person does with it, the glossary terms it introduces (TOP, ETV, Beschluss, Rücklage …) and, where a field or page needs it, an info-i hint. A change to a feature changes its guide in the same pull request. Wrong help is worse than none.
- **Add a guide:** add its id to `GUIDE_IDS` and an entry to `GUIDES` (topic, `public`, `permission`, steps, related guides, terms), then the texts: `help.guide.<idInCamelCase>.title`, `.lead`, and `.step<n>.text` per step, in German first, then every other language. The registry test fails on a missing or unused key.
- **Describe what the app does today.** Check every step against the page it explains. No guide for a feature that does not exist yet.
- **Only sign-in guides and sign-in terms may be public.** A public guide has the topic `signIn`, no permission, and links only to public guides and public terms (a test fails otherwise). A guide that needs a permission names it in `permission`; it is then hidden from everyone else, like the page it explains.
- **No personal or internal data in help**, public or not. Guides, screenshots and examples use invented data (the repository is public).
- **Tone:** clear, factual, du, short sentences, active verbs, no jargon without a glossary entry (`design/30-Tonalitaet.md`). Say what the person sees and does, with the words of the buttons.
- **Never ask a person to pass on a password, a code from the authenticator app or a link they received to anyone**, the contact included. The contact block says so; a guide that hands over a link (the admin guides) says to give it only to the person it is for.
- **Guides are templates, not HTML.** A guide is a title, one lead sentence, numbered steps and per step at most one screenshot with an alt text. No raw HTML, no markup in a message.
- **Screenshots** come from the generator of #123, in the same pull request as the step they show. A step with a `screenshot` is named `<guide id>-<step number>.png` and needs an alt text key (`.step<n>.alt`) and an entry in `e2e/screenshots/shots.ts` (the route, `signedOut` for a visitor, a `mask` for a date or a secret). Then run `pnpm --filter @wegweiser/e2e run screenshots:update`, look at every new image (invented data only, no link, no secret) and commit it; CI fails on an image that no longer matches its screen. See `docs/agents/testing.md`.
- **Info-i hints** (#125) are used sparingly: at most one per form section or page head, for a term or a consequence a non-technical person would not know, never instead of a clear label.
- **The welcome dialog** (#126) shows the steps of `INTRODUCTION_STEPS` once after the first sign-in and again from the help overview. A feature that changes the navigation, the help or the settings changes the step texts (`welcome.step.*`) in the same pull request. Raise `INTRODUCTION_VERSION` only for a substantially changed introduction: everyone then sees it again.
