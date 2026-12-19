# Dashboard Frame Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every page that sits in the shell today sits in the corporate design's app frame `wg-app`: a collapsible sidebar with groups and a user card, a top bar with large text, theme and avatar, a page head on each page, the footer, and below 960 px a tab bar that always sits at the bottom edge of the screen (#91).

**Architecture:** The shell is rebuilt with the markup and classes of the artifact's navigation component: `aside.wg-sidebar` (brand, toggle, grouped navigation from `NAV_GROUPS` filtered by permission, user card) beside `div.wg-body` (top bar, `main.wg-content`, footer, tab bar), styled by `bundle.css`; `shell.css` keeps only the skip link, the `100dvh` floor and the footer spacing. The collapse state lives in `SettingsStore` next to theme and text size; a new `EffectiveTheme` service tells the top bar whether the page is dark without writing to `<html>`, which stays the job of `ThemeApplier`. Each page renders its own `wg-pagehead`.

**Tech Stack:** Angular 22 (standalone, zoneless, signals), the design files of part 1 (`bundle.css`, `tokens.css`, the icon sprite with `bell` and `log-out`), the message catalog of `@wegweiser/shared`, `ng test` (Vitest, jsdom), Storybook 11 with the Vitest addon and axe, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-19-corporate-design-update-design.md` (part 3). Issue: #114, epic #111. Depends on the plans `2026-12-19-design-system-update.md` (part 1) and `2026-12-19-du-for-everyone.md` (part 2).

**Choices of this plan** (the spec's "Left to the builder", and what it does not fix):
- Initials: first letter of the first and of the last word (`Cher` → `C`). Role line: the role labels of the person, joined by `, `.
- The collapse state is stored as `sidebar: 'expanded' | 'collapsed'` in `wg.settings`. The boot script does not apply it: the frame exists only after Angular renders, and the store reads the value before that first render.
- Overlines: overview "Verwaltungsbeirat" (as in the artifact, replacing "WEGweiser"), people "Verwaltung" (its sidebar group), settings "Dein Konto", security "Einstellungen".
- The "Angemeldet als" block on the settings page shows up to 960 px only; on wider screens the user card does that job.
- `.wg-app` gets `min-height: 100dvh` in `shell.css`: the `100vh` of `bundle.css` is the tallest viewport on a phone, so a short page would put the tab bar under the browser's toolbar.
- "Mehr" is not built: today's tab bar has at most three entries. A unit test fails once a fifth entry would be needed.

## Global Constraints

- **Tokens only:** colors, sizes, spacing, radii as `var(--…)`; no hex, no px in app CSS except in width media features (`tools/stylelint.config.mjs`). `bundle.css` and `tokens.css` are never edited by hand.
- **`wg-*` first:** the frame uses the artifact's classes (`wg-app`, `wg-sidebar*`, `wg-topbar*`, `wg-iconbtn`, `wg-pagehead*`, `wg-content`, `wg-avatar*`, `wg-sr`, `wg-tabbar`, `wg-footer`); app CSS only for what `bundle.css` lacks. `wg-shell`, `wg-nav`, `shell-brand` and `shell-account` disappear.
- **Targets:** every control at least 44 px (`--touch-min`), also with large text (20 px) and in the collapsed sidebar.
- **Focus and keyboard:** focus always visible, everything by keyboard, the skip link stays the first tab stop and focuses `main#main` without a route change.
- **Status:** always icon and word (the people page's chips keep both).
- **Breakpoint:** 960 px in px (`@media (max-width: 960px)`, as `bundle.css`); wider is the sidebar layout.
- **One primary button per view:** the top bar has none and no divider; the people page keeps "Person einladen" as its only primary button.
- **No dead controls:** no search, "Aufgabe anlegen", notifications, "Mehr" or empty group (spec, anti-goals).
- **Texts:** every visible text and every `aria-label` is a message key in `de` and `en`; German is the source, written with "du" only (part 2). The catalog guard and the literal-text guard stay green.
- **Rules of the repo:** `inject()`, `templateUrl`, `OnPush`, signals; test imports from `vite-plus/test`; specs narrow `fixture.nativeElement` with `assert(host instanceof HTMLElement)`; story `play` functions assert `t(...)`, never German literals; invented example data only.

## Review Focus

Inputs and failure modes the spec implies but no happy path shows, most likely first.

1. A person without `users.manage`: no "Verwaltung" title, no empty list, two tabs. → Tasks 3 and 4.
2. The theme button while the settings follow a dark device: it shows pressed, and one click must give explicit light, not dark again. → Task 5.
3. Storage blocked: the toggle still collapses for this page and nothing throws. → Task 1.
4. A one-word or a very long name: initials `C` and greeting "Hallo Cher.", a long name truncated in the user card without widening the page. → Tasks 2, 6 and 7.
5. The collapsed sidebar with large text and by keyboard: targets stay 44 px, the label shows on keyboard focus. → Tasks 6 and 8.

## File structure

- `apps/web/src/app/shell/`: `shell.{ts,html,css,spec.ts,stories.ts}` (the frame), `nav-items.ts` and its spec (groups and tab entries).
- `apps/web/src/app/ui/person-name.ts`: first name and initials.
- `apps/web/src/app/settings/effective-theme.ts`: whether the page shows dark. `settings/testing/fake-media-query.ts` and `settings/testing/memory-storage.ts`: test doubles moved out of a spec and a story.
- The pages keep their head in their own template.

---

### Task 1: Sidebar state and the shown theme

**Files:**
- Create: `apps/web/src/app/settings/effective-theme.ts`, `apps/web/src/app/settings/testing/fake-media-query.ts` (the class `FakeMediaQuery` moved out of `theme-applier.spec.ts`)
- Modify: `apps/web/src/app/settings/settings-store.ts`, `apps/web/src/app/settings/theme-applier.ts`, `apps/web/public/boot-theme.js` (doc comment only)
- Test: `apps/web/src/app/settings/settings-store.spec.ts`, `apps/web/src/app/settings/effective-theme.spec.ts`, `apps/web/src/app/settings/theme-applier.spec.ts`

**Interfaces:**
- Produces: `type SidebarState = 'collapsed' | 'expanded'` (exported from `settings-store.ts`); `SettingsStore.sidebar: Signal<SidebarState>` (default `'expanded'`) and `setSidebar(state: SidebarState): void`; stored key order `['theme', 'textSize', 'language', 'sidebar']`.
- Produces: `EffectiveTheme` (`providedIn: 'root'`) with `dark: Signal<boolean>`: true for `theme === 'dark'`, or `'system'` while `(prefers-color-scheme: dark)` matches; it follows the media query's `change` event. `ThemeApplier` injects it and writes `dark()` to `data-theme`; its behavior is unchanged.

- [ ] **Step 1: Write the failing tests.** In `settings-store.spec.ts`, add `,"sidebar":"expanded"` before the closing brace of the four exact JSON strings, then:

```ts
it('defaults to an expanded sidebar', () => {
	expect(createStore().sidebar()).toBe('expanded');
});
it('keeps a collapsed sidebar on this device', () => {
	createStore().setSidebar('collapsed');
	expect(localStorage.getItem(KEY)).toBe(
		'{"theme":"system","textSize":"normal","language":null,"sidebar":"collapsed"}',
	);
	TestBed.resetTestingModule();
	expect(createStore().sidebar()).toBe('collapsed');
});
it('ignores an unknown stored sidebar state', () => {
	localStorage.setItem(KEY, '{"sidebar":"hidden"}');
	expect(createStore().sidebar()).toBe('expanded');
});
it('keeps the sidebar choice for the page when the storage throws', () => {
	vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
	const store = createStore();
	store.setSidebar('collapsed');
	expect(store.sidebar()).toBe('collapsed');
});
```

`effective-theme.spec.ts` (stub `matchMedia` with `FakeMediaQuery`, `SETTINGS_STORAGE` `null`, `TestBed.tick()` after each change): `'is dark when the settings follow a dark device'` (`true`), `'follows a device change while on system'` (`fire(false)` → `false`), `'is light after an explicit light choice on a dark device'` (`setTheme('light')` → `false`), `'is dark after an explicit dark choice on a light device'` (`true`). `theme-applier.spec.ts` imports `FakeMediaQuery` from `#/settings/testing/fake-media-query` and keeps its tests.

- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web test`. Expected: FAIL (`sidebar`, `setSidebar`, `EffectiveTheme` missing).
- [ ] **Step 3: Implement.** `isSidebarState(value: unknown): value is SidebarState` next to `isTheme`; `read()` and `write()` handle `sidebar`; the class comment names the new shape. `EffectiveTheme` takes the `matchMedia` part out of `ThemeApplier`. The comment of `boot-theme.js` lists `sidebar: 'expanded' | 'collapsed'` as read by the app only; the script's logic and `tools/test/boot-theme.test.ts` stay unchanged.
- [ ] **Step 4: Run** `pnpm --filter @wegweiser/web test` and `vp test run tools/test/boot-theme.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): keep the sidebar state and the shown theme`.

### Task 2: First name and initials

**Files:**
- Create: `apps/web/src/app/ui/person-name.ts`
- Test: `apps/web/src/app/ui/person-name.spec.ts`

**Interfaces:**
- Produces: `firstName(name: string): string` (the first word, `''` for a blank name) and `initials(name: string): string` (first character of the first word plus of the last word when there are two or more, upper-cased with `toLocaleUpperCase()`; split by code point, `[...word][0]`). Words are separated by whitespace; a hyphen does not split.

- [ ] **Step 1: Write the failing tests.**

```ts
it('takes the first word as the first name', () => {
	expect(firstName('Erika Beispiel')).toBe('Erika');
	expect(firstName('  Cher ')).toBe('Cher');
	expect(firstName('   ')).toBe('');
});
it('takes the first letters of the first and the last word', () => {
	expect(initials('Erika Beispiel')).toBe('EB');
	expect(initials('Max von Muster')).toBe('MM');
	expect(initials('hildegard übel')).toBe('HÜ');
});
it('takes one letter of a one-word name', () => {
	expect(initials('Cher')).toBe('C');
});
it('counts a hyphenated name as one word', () => {
	expect(initials('Friederike-Wilhelmine von Beispielfeld-Musterfeld')).toBe('FB');
});
it('gives nothing for a blank name', () => {
	expect(initials(' ')).toBe('');
});
```

- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web test`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** both functions as in Interfaces.
- [ ] **Step 4: Run** `pnpm --filter @wegweiser/web test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): add first name and initials helpers`.

### Task 3: Navigation groups

**Files:**
- Modify: `apps/web/src/app/shell/nav-items.ts`, `packages/shared/src/i18n/messages/{de,en}/shell.ts`
- Test: `apps/web/src/app/shell/nav-items.spec.ts`

**Interfaces:**
- Produces: `interface NavItem { icon: IconName; labelKey: MessageKey; path: string; permission?: AppPermission }` (readonly); `interface NavGroup { id: 'admin' | 'board'; labelKey: MessageKey; items: readonly NavItem[] }`; `NAV_GROUPS` = board (`shell.group.board`: overview, `home`, `''`), admin (`shell.group.admin`: people, `users`, `'personen'`, `users.manage`); `SETTINGS_ITEM` (`user`, `shell.nav.settings`, `'einstellungen'`); `visibleGroups(groups: readonly NavGroup[], can: (permission: AppPermission) => boolean): readonly NavGroup[]` (drops hidden entries, then empty groups); `tabItems(groups: readonly NavGroup[]): readonly NavItem[]` (the entries in order, then `SETTINGS_ITEM`). `NAV_ITEMS` goes.
- Messages: `shell.group.board` "Beirat" / "Advisory board", `shell.group.admin` "Verwaltung" / "Administration".

- [ ] **Step 1: Write the failing tests.**

```ts
const MAX_TABS = 4; // corporate design: at most four tabs, "Mehr" beyond that
const ids = (groups: readonly NavGroup[]) => groups.map((group) => group.id);

it('shows a person without permissions only the Beirat group', () => {
	expect(ids(visibleGroups(NAV_GROUPS, () => false))).toStrictEqual(['board']);
});
it('drops a group whose entries are all hidden', () => {
	const admin = NAV_GROUPS.filter((group) => group.id === 'admin');
	expect(visibleGroups(admin, () => false)).toStrictEqual([]);
});
it('keeps the order of the groups', () => {
	expect(ids(visibleGroups(NAV_GROUPS, () => true))).toStrictEqual(['board', 'admin']);
});
it('puts the settings last in the tab bar', () => {
	const paths = tabItems(visibleGroups(NAV_GROUPS, () => true)).map((item) => item.path);
	expect(paths).toStrictEqual(['', 'personen', 'einstellungen']);
});
it('never needs "Mehr" with the entries of today', () => {
	for (const can of [() => true, () => false]) {
		expect(tabItems(visibleGroups(NAV_GROUPS, can)).length).toBeLessThanOrEqual(MAX_TABS);
	}
});
```

- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web test`. Expected: FAIL.
- [ ] **Step 3: Implement** and add the two keys in both languages. The shell still uses `NAV_ITEMS` until Task 4: keep a temporary `NAV_ITEMS = [...tabItems(NAV_GROUPS)]` export and delete it in Task 4.
- [ ] **Step 4: Run** `pnpm --filter @wegweiser/web test` and `vp test run packages/shared`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): group the navigation entries`.

### Task 4: The frame: sidebar, content, footer and tab bar

**Files:**
- Modify: `apps/web/src/app/shell/{shell.ts,shell.html,shell.css}`, `apps/web/src/app/shell/nav-items.ts` (remove `NAV_ITEMS`), `apps/web/src/app/ui/wordmark.css` (comment: the brand rows of `.wg-sidebar__brand` and `.wg-topbar__brand` size the wordmark), `packages/shared/src/i18n/messages/{de,en}/shell.ts`
- Test: `apps/web/src/app/shell/shell.spec.ts` (rewritten)

**Interfaces:**
- Consumes: Tasks 1–3, `SessionStore.me()`, `can()`, `signOut()`, `WegIdentity.identity`, `AppVersion.version`, `roleLabelKey` from `@wegweiser/shared`.
- Produces (protected in `Shell`): `groups = computed(() => visibleGroups(NAV_GROUPS, (p) => this.session.can(p)))`, `tabs = computed(() => tabItems(this.groups()))`, `collapsed = computed(() => this.settings.sidebar() === 'collapsed')`, `toggleSidebar(): void`, `initials` and `roleKeys` (computed from `me()`), `signOut()`, `skipToMain(event)` (unchanged).
- Messages: `shell.brandLink` "WEGweiser, zur Übersicht" / "WEGweiser, to the overview"; `shell.sidebarToggle` "Seitenleiste" / "Sidebar". `shell.navLabel`, `shell.tabbarLabel`, `shell.signOut` stay.

- [ ] **Step 1: Write the failing tests.** Setup: `localStorage.clear()`, `vi.stubGlobal('matchMedia', () => new FakeMediaQuery(false))`, providers `provideRouter([])`, `{ provide: SETTINGS_STORAGE, useValue: localStorage }`, the `AppVersion` and `WegIdentity` stubs of today; a helper `render(me: MeResponse = BOARD_ME): Promise<HTMLElement>` adds `provideFakeSession(me)`. Tests:
  - `'shows a person without users.manage only the Beirat group'`: `.wg-sidebar__label` texts `['Beirat']`; links in `#sidebar-nav` `['Übersicht']`; `.wg-tabbar a` texts `['Übersicht', 'Einstellungen']`.
  - `'shows an admin the Verwaltung group with Personen'` (`ADMIN_ME`): labels `['Beirat', 'Verwaltung']`; tabs `['Übersicht', 'Personen', 'Einstellungen']`.
  - `'names each list by its group title'`: for every `.wg-sidebar__group`, `ul.getAttribute('aria-labelledby')` equals the `id` of its `.wg-sidebar__label`; the ids are unique.
  - `'shows the person in the user card and signs out'`: `.wg-sidebar__user strong` is `Erika Beispiel`, `small` is `Beirat`, `.wg-avatar` is `EB`; the button `[aria-label="Abmelden"]` calls `signOut` once (`vi.spyOn(TestBed.inject(SessionStore), 'signOut')`).
  - `'lists every role of the person'` (`{ ...BOARD_ME, roles: ['board', 'admin'] }`): `small` is `Beirat, Admin`.
  - `'collapses the sidebar and keeps the choice'`: the toggle has `aria-label="Seitenleiste"`, `aria-controls="sidebar-nav"`, `aria-expanded="true"`; after a click `.wg-app` has `data-sidebar="collapsed"`, `aria-expanded="false"`, the same label, and `localStorage['wg.settings']` contains `"sidebar":"collapsed"`.
  - `'starts collapsed when the device keeps it so'`: storage `{"sidebar":"collapsed"}` before `render` → `data-sidebar="collapsed"`, `aria-expanded="false"`.
  - `'builds on wg-app, not on the old shell'`: `.wg-shell, .wg-nav, .shell-brand, .shell-account` match nothing; `main#main.wg-content` is inside `.wg-body`, and the children of `.wg-body` end with `MAIN`, `FOOTER`, `NAV` (the tab bar last).
  - The identity tests of today, with the address read from `.wg-sidebar__brand small` and the footer logo counted as `footer img` (the two app icon images of the brand row are always there).
  - The English test of today, with `signOut` read from the user card button's `aria-label` (`Sign out`) and the label of `#sidebar-nav` (`Main navigation`).
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web test`. Expected: FAIL.
- [ ] **Step 3: Write the template.** The skip link first, then `div.wg-app [attr.data-sidebar]="collapsed() ? 'collapsed' : 'expanded'"` with `aside.wg-sidebar` and `div.wg-body`. Brand row: `a.wg-sidebar__brand routerLink="/" [attr.aria-label]="'shell.brandLink' | t"` with `img.wg-logo.wg-logo--light` (`logos/WEGweiser-App-Icon-hell.svg`) and `img.wg-logo.wg-logo--dark` (`…-dunkel.svg`), both `alt=""`, then `<span><wg-wordmark />` and, once the identity is loaded, `<small>{{ weg.address }}</small></span>`. Toggle and groups, as the corporate design wires them:

```html
<button type="button" class="wg-sidebar__toggle" aria-controls="sidebar-nav"
	[attr.aria-expanded]="!collapsed()" [attr.aria-label]="'shell.sidebarToggle' | t" (click)="toggleSidebar()">
	<span><wg-icon name="chevron-down" /></span>
</button>
<nav id="sidebar-nav" class="wg-sidebar__nav" [attr.aria-label]="'shell.navLabel' | t">
	@for (group of groups(); track group.id) {
		<div class="wg-sidebar__group">
			<p class="wg-sidebar__label" [id]="'nav-group-' + group.id">{{ group.labelKey | t }}</p>
			<ul [attr.aria-labelledby]="'nav-group-' + group.id">
				<!-- per item: li > a[routerLink] routerLinkActive ariaCurrentWhenActive="page"
				     [routerLinkActiveOptions]="{ exact: item.path === '' }" > wg-icon + span.wg-sidebar__text -->
			</ul>
		</div>
	}
</nav>
```

  User card (`@if (session.me(); as me)`): `div.wg-sidebar__user` > `span.wg-avatar[aria-hidden="true"]` (initials), `div` > `strong` (name) + `small` (role keys through `t`, `, ` between them), `button.wg-iconbtn[type=button]` with `[attr.aria-label]="'shell.signOut' | t"` and `<wg-icon name="log-out" />`. Body: `header.wg-topbar` with `a.wg-topbar__brand routerLink="/"` (same `aria-label`, `<wg-wordmark />`) and `span.wg-topbar__spacer` (Task 5 adds the controls), `main#main.wg-content[tabindex=-1]`, the footer of today unchanged, `nav.wg-tabbar` over `tabs()` with the link markup of today.
- [ ] **Step 4: Write `shell.css`.** Keep `.skip-link`. Remove every other rule of today, then: `:host { display: block; }`; `.wg-app { min-height: 100dvh; }` (comment: #91); `.wg-footer { margin-inline: var(--space-6); max-width: var(--content-max); }`; in `@media (max-width: 960px)`: `.wg-footer { margin-inline: var(--space-4); }`, `.wg-content { padding-block-end: var(--space-5); }` (the tab bar is sticky in the flow and covers nothing at the end, so the `6rem` of `bundle.css` would only push the footer away), `.wg-tabbar { padding-block-end: env(safe-area-inset-bottom, 0); }`.
- [ ] **Step 5: Run** `pnpm --filter @wegweiser/web test`, `vp test run packages/shared tools/test/no-literal-text.test.ts`, `pnpm lint:css`, `pnpm --filter @wegweiser/web run lint:templates` and `grep -rnE "wg-shell|wg-nav|shell-brand|shell-account|NAV_ITEMS" apps/web/src/app`. Expected: PASS; grep prints nothing. The shell stories fail until Task 6.
- [ ] **Step 6: Commit** `feat(web): rebuild the shell on the app frame`.

### Task 5: The top bar

**Files:**
- Modify: `apps/web/src/app/shell/{shell.ts,shell.html}`, `packages/shared/src/i18n/messages/{de,en}/shell.ts`
- Test: `apps/web/src/app/shell/shell.spec.ts`

**Interfaces:**
- Consumes: `EffectiveTheme.dark`, `SettingsStore.textSize()`, `setTextSize`, `setTheme`, `initials` (Task 4).
- Produces (protected): `largeText = computed(() => this.settings.textSize() === 'large')`, `dark = inject(EffectiveTheme).dark`, `toggleTextSize(): void`, `toggleTheme(): void` (`setTheme(this.dark() ? 'light' : 'dark')`, never `'system'`).
- Messages: `shell.largeText` "Große Schrift" / "Large text"; `shell.largeTextGlyph` "Aa" / "Aa" (the button's visible text; the literal-text guard forbids it in the template); `shell.darkTheme` "Dunkles Design" / "Dark theme"; `shell.profileLink` "Deine Einstellungen" / "Your settings".

- [ ] **Step 1: Write the failing tests.**
  - `'switches the text size'`: the button `[aria-label="Große Schrift"]` shows `Aa` and `aria-pressed="false"`; a click gives `textSize()` `'large'` and `aria-pressed="true"`; a second click `'normal'`.
  - `'switches between light and dark explicitly'`: `[aria-label="Dunkles Design"]` has `aria-pressed="false"` and its `use` href ends in `#moon`; a click gives `theme()` `'dark'`, `aria-pressed="true"`, `#sun`; a second click `'light'`.
  - `'switches a device-following dark theme to light'`: `FakeMediaQuery(true)` and theme `system` → `aria-pressed="true"`; a click gives `theme()` `'light'`.
  - `'links the avatar to the settings'`: `.wg-topbar a.wg-iconbtn` has `href="/einstellungen"`, `aria-label="Deine Einstellungen"` and the text `EB` in `.wg-avatar.wg-avatar--s[aria-hidden="true"]`.
  - `'has no primary action and no divider'`: `.wg-topbar .wg-btn--primary` and `.wg-topbar__divider` match nothing.
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web test`. Expected: FAIL.
- [ ] **Step 3: Implement.** After the spacer: `button.wg-iconbtn[type=button]` with `[attr.aria-pressed]="largeText()"`, the label `shell.largeText` and the glyph; `button.wg-iconbtn.wg-iconbtn--opt[type=button]` with `[attr.aria-pressed]="dark()"`, the label `shell.darkTheme` and `<wg-icon [name]="dark() ? 'sun' : 'moon'" />` (`--opt` hides it below 960 px); `a.wg-iconbtn routerLink="/einstellungen"` with the label `shell.profileLink` and the small avatar.
- [ ] **Step 4: Run** the commands of Task 4 Step 5. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): add the top bar controls`.

### Task 6: Shell stories

**Files:**
- Create: `apps/web/src/app/settings/testing/memory-storage.ts` (`MemoryStorage` moved out of `settings-page.stories.ts`, with `constructor(entries: Readonly<Record<string, string>> = {})`)
- Modify: `apps/web/src/app/shell/shell.stories.ts` (rewritten), `apps/web/src/app/settings/settings-page.stories.ts` (import), `docs/agents/testing.md`
- Test: the stories in `stories-light-de`, `stories-dark-de`, `stories-light-en`

**Interfaces:** Consumes Tasks 1–5. The meta adds `{ provide: SETTINGS_STORAGE, useClass: MemoryStorage }`, so a toggle click leaves nothing behind; a story that needs a stored state provides `useValue: new MemoryStorage({ 'wg.settings': '{"sidebar":"collapsed"}' })`. The shell does not start `ThemeApplier`, so the theme of the story project stays on `<html>`.

- [ ] **Step 1: Write the stories** (`MIN_TARGET_PX = 44`; `NARROW = { viewport: { isRotated: false, value: 'mobile1' } }`, 320 × 568):
  - `Wide` (board): the first Tab focuses `t('shell.skipLink')`; `within(nav).getByRole('list', { name: t('shell.group.board') })` holds the overview link with `aria-current="page"`; `queryByRole('list', { name: t('shell.group.admin') })` is `null`; the button `t('shell.signOut')` and the large-text button (`aria-pressed="false"`) are visible; `queryByRole('navigation', { name: t('shell.tabbarLabel') })` is `null`; the footer shows `t('shell.version', { version: 'abc1234' })`.
  - `Admin`: the list `t('shell.group.admin')` holds the link `t('shell.nav.people')`.
  - `Collapsed` (stored collapsed): the toggle has `aria-expanded="false"`; the overview link keeps its name `t('shell.nav.overview')` while its `.wg-sidebar__text` is at most 1 px wide; the sign-out button is visible; after a click on the toggle `aria-expanded="true"` and the text is wider than 1 px.
  - `CollapsedLargeText` (stored collapsed): `beforeEach` sets `document.documentElement.dataset['textsize'] = 'large'` and returns a cleanup that deletes it; every link in the sidebar, the toggle and the sign-out button are at least `MIN_TARGET_PX` high and wide; `document.documentElement.scrollWidth <= window.innerWidth`.
  - `Narrow` (`globals: NARROW`): `queryByRole('navigation', { name: t('shell.navLabel') })` is `null`; the tab bar holds exactly the links `t('shell.nav.overview')` and `t('shell.nav.settings')`; `Math.abs(tabbar.getBoundingClientRect().bottom - window.innerHeight) <= 1`; `queryByRole('button', { name: t('shell.darkTheme') })` is `null`; the large-text button and the link `t('shell.profileLink')` are visible; no horizontal scroll.
  - `LongName` (`{ ...BOARD_ME, name: 'Friederike-Wilhelmine von Beispielfeld-Musterfeld' }`): the avatar reads `FB`; the user card's `strong` has `scrollWidth > clientWidth`; no horizontal scroll.
  - `IdentityLoaded` and `IdentityLoading` as today, with the address read inside the link `t('shell.brandLink')` and the logo counted in the footer.
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web run test:stories`. Expected: PASS in all three projects, axe included. To see `Narrow` fail for the right reason, remove `min-height: 100dvh` from `shell.css` once, run, and restore it.
- [ ] **Step 3: Docs.** `docs/agents/testing.md`, section Storybook, gains: a story for a narrow screen sets `globals: { viewport: { isRotated: false, value: 'mobile1' } }` (320 × 568); the Vitest addon resizes the page to it, otherwise a story runs at 1200 × 900. A story that changes `<html>` (text size) undoes it in the cleanup its `beforeEach` returns.
- [ ] **Step 4: Commit** `test(web): cover the frame in stories`.

### Task 7: Page heads and the account block

**Files:**
- Modify: `apps/web/src/app/pages/overview-page.{ts,html,stories.ts}`, `apps/web/src/app/people/people-page.{html,css}`, `apps/web/src/app/settings/settings-page.{ts,html,css,spec.ts,stories.ts}`, `apps/web/src/app/settings/security-page.html`, `apps/web/src/app/app.spec.ts` (add `provideFakeSession(null)`: the overview now reads the session), `packages/shared/src/i18n/messages/{de,en}/{pages,people,settings,security}.ts`, `docs/agents/ui.md`
- Create: `apps/web/src/app/pages/overview-page.spec.ts`

**Interfaces:**
- Consumes: `firstName` (Task 2), `SessionStore.me()` and `signOut()`.
- Produces: every page in the shell opens with `div.wg-pagehead` > `div` > `p.wg-overline`, `h1.wg-title`, optional `p.wg-pagehead__lead`, then an optional `div.wg-pagehead__actions`. `OverviewPage.firstName` (computed). `SettingsPage.signOut(): Promise<void>`.
- Messages: `pages.overview.greeting` "Hallo {firstName}." / "Hello {firstName}."; `pages.overview.overline` becomes "Verwaltungsbeirat" / "Advisory board"; `people.overline` "Verwaltung" / "Administration"; `settings.overline` "Dein Konto" / "Your account"; `security.overline` "Einstellungen" / "Settings"; `settings.signedInAs` "Angemeldet als {name}" / "Signed in as {name}".

- [ ] **Step 1: Write the failing tests.** `overview-page.spec.ts` reads `p.wg-pagehead__lead` (`TEXT` is the German `pages.overview.text`):
  - `'greets the person by the first word of the name'` (`BOARD_ME`): `` `Hallo Erika. ${TEXT}` ``.
  - `'greets a one-word name'` (`{ ...BOARD_ME, name: 'Cher' }`): `` `Hallo Cher. ${TEXT}` ``.
  - `'leaves the greeting out without a name'` (`provideFakeSession(null)`): `TEXT`.
  `settings-page.spec.ts`: every `configureTestingModule` adds `provideFakeSession(BOARD_ME)`; new `'names the signed-in person and signs out'`: `.settings-account p` is `Angemeldet als Erika Beispiel`; a click on its button `Abmelden` calls `signOut` once.
- [ ] **Step 2: Run** `pnpm --filter @wegweiser/web test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Overview: the lead holds the greeting (only with a first name) and `pages.overview.text`, one space between them. People: the head of today becomes `wg-pagehead` with `h1#people-title` and "Person einladen" (`wg-btn--primary`, unchanged) in `wg-pagehead__actions`; remove `.people-head` from the CSS and replace `.people-hidden` by `wg-sr`. Settings: below the page head `div.settings-account` with `<p>` (`settings.signedInAs`) and `button.wg-btn.wg-btn--secondary.wg-btn--sm[type=button]` (`shell.signOut`); CSS `.settings-account { display: none; }` and in `@media (max-width: 960px)` flex, wrapped, `gap: var(--space-3)`, `margin-block-end: var(--space-5)`. Security: page head with its overline.
- [ ] **Step 4: Stories.** Overview: `provideFakeSession(BOARD_ME)`; the lead shows `t('pages.overview.greeting', { firstName: 'Erika' })`. Settings: the meta adds `provideFakeSession(BOARD_ME)`; `SecurityLink` expects the text `t('settings.signedInAs', { name: BOARD_ME.name })` `not.toBeVisible()`; new `AccountOnNarrowScreen` (`globals` narrow as in Task 6) expects it and the button `t('shell.signOut')` visible. People: `canvasElement.querySelectorAll('.wg-btn--primary')` has length 1.
- [ ] **Step 5: Docs.** `docs/agents/ui.md`, Design system: "The shell (`apps/web/src/app/shell/`) owns the frame: sidebar, top bar, footer and tab bar. Every page in it opens with `wg-pagehead` and has at most one primary button, because the top bar has none yet."
- [ ] **Step 6: Run** `pnpm --filter @wegweiser/web test`, `pnpm --filter @wegweiser/web run test:stories`, `vp test run packages/shared tools/test/no-literal-text.test.ts`, `pnpm lint:css`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(web): open every page with a page head`.

### Task 8: End-to-end

**Files:**
- Modify: `e2e/tests/shell.spec.ts`, `e2e/support/people.ts` (`signOut`), `e2e/tests/people.spec.ts` (line with `name: 'Übersicht'`), `e2e/tests/language.spec.ts` (line with `name: 'Overview'`), `docs/agents/testing.md`

**Interfaces:** Consumes the frame. `signOut(page)` now goes to `/einstellungen`, waits for the heading "Einstellungen" and clicks the first visible button "Abmelden" (the user card from 960 px, the account block below). The brand link "WEGweiser, zur Übersicht" also matches a non-exact `'Übersicht'`, so the two link lookups take `exact: true`.

- [ ] **Step 1: Write the tests** in `shell.spec.ts`, with a helper `tabTo(page: Page, text: string): Promise<void>` that presses Tab at most 20 times until `document.activeElement?.textContent?.trim()` equals `text` and throws otherwise:
  - `'navigation by keyboard opens the people page'` (both projects): on `/`, after the heading "Übersicht", `tabTo(page, 'Personen')`; the focused element's `outlineStyle` is not `none`; Enter; URL ends in `/personen`, heading "Personen", and the visible link `{ exact: true, name: 'Personen' }` has `aria-current="page"`.
  - `'the collapsed sidebar survives a reload and shows labels on keyboard focus'` (desktop only, `test.skip` otherwise): click the button "Seitenleiste"; `aria-expanded="false"` and `.wg-app[data-sidebar="collapsed"]`; reload; both again; `tabTo(page, 'Übersicht')`; the box of `.wg-sidebar__nav a[aria-current="page"] .wg-sidebar__text` is wider than 1 px.
  - `'the tab bar sits at the bottom edge of the screen'` (phone only): for `/` (heading "Übersicht") and `/einstellungen` (heading "Einstellungen"), the box of the navigation "Hauptnavigation (schmal)" ends within 1 px of `page.viewportSize().height`; on `/` also `document.documentElement.scrollHeight <= viewport height`, so the short page stays short and the test cannot pass through `sticky` alone.
  - `'the settings page names the signed-in person on a phone'` (phone only): on `/einstellungen` the text `` `Angemeldet als ${FIRST_ADMIN.name}` `` and the button "Abmelden" are visible. No click: signing out would end the shared admin's session for the tests beside it.
  - `'shows the shell with wordmark and title'` gains: the text `Hallo Erika.` is visible.
- [ ] **Step 2: Docs.** `docs/agents/testing.md`, End-to-end: on a phone the only sign-out is on the settings page, so `signOut` goes there; a test never signs out the shared admin.
- [ ] **Step 3: Run** `docker compose down -v`, `pnpm --filter @wegweiser/shared build`, then `pnpm --filter @wegweiser/e2e run test:e2e`. Expected: PASS in `desktop` and `phone`, `a11y.spec.ts` included (it checks every signed-in page on the new frame in light and dark).
- [ ] **Step 4: Commit** `test(e2e): cover the frame and the tab bar position`.

### Task 9: CI and changeset

**Files:**
- Create: `.changeset/dashboard-frame.md`

- [ ] **Step 1: Changeset** (`docs/agents/tooling.md`: every user-facing change gets one):

```md
---
'@wegweiser/web': minor
---

Move the app into the dashboard frame: grouped sidebar that collapses, top bar with large text and theme, page heads, and a tab bar that stays at the bottom of the screen on narrow screens
```

- [ ] **Step 2: Run** `docker compose down -v`, then `pnpm run ci`. Expected: PASS. Check `pnpm outdated -r` before the pull request.
- [ ] **Step 3: Commit** `chore: add a changeset for the dashboard frame`.
- [ ] **Step 4: Pull request** through `commit-and-pr`: "Closes #114", "Closes #91", "Part of #111". #96 stays open: this change only shows who is signed in on narrow screens (its last point); clearing state on sign-out and a message for a failed sign-out remain.

## Self-review

- **Spec coverage:** sidebar with brand, groups by permission, `aria-labelledby`, `aria-current` and user card (Tasks 3, 4); collapsing with fixed label, `aria-expanded`, `aria-controls`, kept per device (1, 4, 6, 8); top bar with large text, explicit light and dark, avatar to the settings, no divider (5); page heads, the overview greeting and the people page's primary button (7); footer below the content, tab bar last (4); narrow layout with three tabs, the hidden theme button and the settings block (4, 5, 7); the tab bar at the bottom edge on short pages (#91: 4, 6, 8); skip link unchanged (4, 8); old shell CSS gone (4); tests in all layers (1–8). The not-found, sign-in, invitation and setup pages stay outside the frame (`app.routes.ts` is unchanged).
- **Type consistency:** `SidebarState`, `SettingsStore.sidebar`/`setSidebar` and `EffectiveTheme.dark` (Task 1) are what Tasks 4 and 5 read; `NavGroup`, `NAV_GROUPS`, `visibleGroups`, `tabItems` (Task 3) feed `groups` and `tabs` (Task 4); `firstName` and `initials` (Task 2) are used by the shell and the overview; `MemoryStorage` and `FakeMediaQuery` live in `settings/testing/`.
- **Proportion:** no dashboard blocks, no search, no notifications, no "Mehr", no profile page (spec, non-goals); the boot script keeps its logic.
