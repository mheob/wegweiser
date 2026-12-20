import { inject, provideAppInitializer, signal } from '@angular/core';
import { provideRouter, Router, withHashLocation } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { IntroductionApi } from '#/introduction/introduction-api';
import { StubIntroductionApi } from '#/introduction/testing/stub-introduction-api';
import { OverviewPage } from '#/pages/overview-page';
import { SettingsPage } from '#/settings/settings-page';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { MemoryStorage } from '#/settings/testing/memory-storage';
import { Shell } from '#/shell/shell';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The smallest height and width of a control (`docs/agents/ui.md`, the token `--touch-min`). */
const MIN_TARGET_PX = 44;

/** 320 x 568: the viewport of the Vitest addon resizes the page to it. */
const NARROW = { viewport: { isRotated: false, value: 'mobile1' } };

const hashLocation = withHashLocation();

/** Invented example values, because the repository is public. */
const EXAMPLE_IDENTITY = {
	address: 'Musterstraße 1, 12345 Musterstadt',
	contactEmail: 'beirat@example.org',
};

/** @returns The footer line of the example identity, in the language of the story. */
function footerLine(): string {
	return t('shell.footer', EXAMPLE_IDENTITY);
}

/** The pages inside the shell. The guards are not part of the story: the session is set per story. */
const pages = [
	{ component: OverviewPage, path: '' },
	{ component: SettingsPage, path: 'einstellungen' },
];

const meta = preview.meta({
	component: Shell,
	decorators: [
		applicationConfig({
			providers: [
				// The hash location (`hashLocation`) keeps the router away from the path of the Storybook iframe.
				provideRouter(pages, hashLocation),
				// The story does not bootstrap the app, so it starts the first navigation itself.
				provideAppInitializer(async () => inject(Router).navigateByUrl('/')),
				{ provide: AppVersion, useValue: { version: signal('abc1234') } },
				{ provide: WegIdentity, useValue: { identity: signal(EXAMPLE_IDENTITY) } },
				provideFakeSession(BOARD_ME),
				{ provide: IntroductionApi, useClass: StubIntroductionApi },
				// A toggle click leaves nothing in `localStorage`.
				{ provide: SETTINGS_STORAGE, useClass: MemoryStorage },
			],
		}),
	],
	// The shell is the whole page: it needs no padding around it.
	parameters: { layout: 'fullscreen' },
	title: 'Shell/Shell',
});

/** @returns The settings storage of a person who collapsed the sidebar before. */
function collapsedStorage(): { provide: typeof SETTINGS_STORAGE; useValue: Storage } {
	return {
		provide: SETTINGS_STORAGE,
		useValue: new MemoryStorage({ 'wg.settings': '{"sidebar":"collapsed"}' }),
	};
}

/**
 * @param element - The result of a query.
 * @returns The element, which must exist and be an HTML element.
 */
function required(element: Element | null): HTMLElement {
	if (!(element instanceof HTMLElement)) {
		throw new TypeError('The expected element is missing.');
	}
	return element;
}

/**
 * @param button - A toggle button.
 * @returns Resolves when the button is visible and not pressed.
 */
async function expectVisibleAndOff(button: HTMLElement): Promise<void> {
	await expect(button).toBeVisible();
	await expect(button).toHaveAttribute('aria-pressed', 'false');
}

/** @returns Whether the page scrolls sideways. */
function scrollsSideways(): boolean {
	return document.documentElement.scrollWidth > window.innerWidth;
}

/** The wide frame of a board member: sidebar, top bar, footer, no tab bar. */
export const Wide = meta.story({
	async play({ canvas }) {
		const nav = await canvas.findByRole('navigation', { name: t('shell.navLabel') });
		await userEvent.tab();
		await expect(canvas.getByRole('link', { name: t('shell.skipLink') })).toHaveFocus();

		const board = within(nav).getByRole('list', { name: t('shell.group.board') });
		await waitFor(async () =>
			expect(within(board).getByRole('link', { name: t('shell.nav.overview') })).toHaveAttribute(
				'aria-current',
				'page',
			),
		);
		await expect(within(nav).queryByRole('list', { name: t('shell.group.admin') })).toBeNull();
		await expect(canvas.getByRole('button', { name: t('shell.signOut') })).toBeVisible();
		await expectVisibleAndOff(canvas.getByRole('button', { name: t('shell.largeText') }));
		await expect(canvas.queryByRole('navigation', { name: t('shell.tabbarLabel') })).toBeNull();
		await expect(
			within(canvas.getByRole('contentinfo')).getByText(t('shell.version', { version: 'abc1234' })),
		).toBeVisible();
	},
});

/** An admin sees the group "Verwaltung" with the page "Personen". */
export const Admin = meta.story({
	decorators: [applicationConfig({ providers: [provideFakeSession(ADMIN_ME)] })],
	async play({ canvas }) {
		const nav = await canvas.findByRole('navigation', { name: t('shell.navLabel') });
		const admin = within(nav).getByRole('list', { name: t('shell.group.admin') });
		await expect(within(admin).getByRole('link', { name: t('shell.nav.people') })).toBeVisible();
	},
});

/** The collapsed sidebar keeps the names of the links and expands again. */
export const Collapsed = meta.story({
	decorators: [applicationConfig({ providers: [collapsedStorage()] })],
	async play({ canvas }) {
		const toggle = await canvas.findByRole('button', { name: t('shell.sidebarToggle') });
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');

		const overview = canvas.getByRole('link', { name: t('shell.nav.overview') });
		const text = required(overview.querySelector('.wg-sidebar__text'));
		await expect(text.getBoundingClientRect().width).toBeLessThanOrEqual(1);
		await expect(canvas.getByRole('button', { name: t('shell.signOut') })).toBeVisible();

		await userEvent.click(toggle);
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect(text.getBoundingClientRect().width).toBeGreaterThan(1);
	},
});

/** Collapsed with large text: every control keeps its 44 px and the page does not scroll sideways. */
export const CollapsedLargeText = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	decorators: [applicationConfig({ providers: [collapsedStorage()] })],
	async play({ canvas, canvasElement }) {
		await canvas.findByRole('button', { name: t('shell.sidebarToggle') });
		const controls = [
			...canvasElement.querySelectorAll('.wg-sidebar a'),
			canvas.getByRole('button', { name: t('shell.sidebarToggle') }),
			canvas.getByRole('button', { name: t('shell.signOut') }),
		];
		await expect(controls.length).toBeGreaterThanOrEqual(4);
		const boxes = controls.map((control) => control.getBoundingClientRect());
		await expect(Math.min(...boxes.map((box) => box.height))).toBeGreaterThanOrEqual(MIN_TARGET_PX);
		await expect(Math.min(...boxes.map((box) => box.width))).toBeGreaterThanOrEqual(MIN_TARGET_PX);
		await expect(scrollsSideways()).toBe(false);
	},
});

/** On a phone: tab bar at the bottom edge instead of the sidebar, no theme button. */
export const Narrow = meta.story({
	globals: NARROW,
	async play({ canvas }) {
		const tabbar = await canvas.findByRole('navigation', { name: t('shell.tabbarLabel') });
		await expect(canvas.queryByRole('navigation', { name: t('shell.navLabel') })).toBeNull();

		const links = within(tabbar).getAllByRole('link');
		await expect(links.map((link) => link.textContent.trim())).toEqual([
			t('shell.nav.overview'),
			t('shell.nav.settings'),
		]);
		await expect(
			Math.abs(tabbar.getBoundingClientRect().bottom - window.innerHeight),
		).toBeLessThanOrEqual(1);
		await expect(canvas.queryByRole('button', { name: t('shell.darkTheme') })).toBeNull();
		await expect(canvas.getByRole('button', { name: t('shell.largeText') })).toBeVisible();
		await expect(canvas.getByRole('link', { name: t('shell.profileLink') })).toBeVisible();
		await expect(scrollsSideways()).toBe(false);
	},
});

/** A long name is cut off in the user card and does not widen the page. */
export const LongName = meta.story({
	decorators: [
		applicationConfig({
			providers: [
				provideFakeSession({
					...BOARD_ME,
					name: 'Friederike-Wilhelmine von Beispielfeld-Musterfeld',
				}),
			],
		}),
	],
	async play({ canvasElement }) {
		const user = await waitFor(() => required(canvasElement.querySelector('.wg-sidebar__user')));
		await expect(user.querySelector('.wg-avatar')).toHaveTextContent('FB');
		const name = required(user.querySelector('strong'));
		await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
		await expect(scrollsSideways()).toBe(false);
	},
});

/** The identity has arrived: the address, the footer line and the logo show. */
export const IdentityLoaded = meta.story({
	async play({ canvas }) {
		const brand = await canvas.findByRole('link', {
			name: t('shell.brandLinkAddress', { address: EXAMPLE_IDENTITY.address }),
		});
		await expect(within(brand).getByText(EXAMPLE_IDENTITY.address)).toBeVisible();
		// A real space between the wordmark and the address, or a screen reader joins them.
		await expect(brand.textContent).toMatch(/WEGweiser\s+(?<next>\S)/u);

		const footer = canvas.getByRole('contentinfo');
		await expect(within(footer).getByText(footerLine())).toBeVisible();
		await expect(
			within(footer).getAllByRole('img', {
				name: t('shell.logoAlt', { address: EXAMPLE_IDENTITY.address }),
			}),
		).toHaveLength(1);
	},
});

/** The identity has not arrived yet: the wordmark shows, the address, the footer line and the logo do not. */
export const IdentityLoading = meta.story({
	decorators: [
		applicationConfig({
			providers: [{ provide: WegIdentity, useValue: { identity: signal(null) } }],
		}),
	],
	async play({ canvas }) {
		const brand = await canvas.findByRole('link', { name: t('shell.brandLink') });
		await expect(within(brand).getByText('WEG')).toBeVisible();
		await expect(within(brand).queryByText(EXAMPLE_IDENTITY.address)).toBeNull();

		const footer = canvas.getByRole('contentinfo');
		await expect(within(footer).queryByText(footerLine())).toBeNull();
		await expect(footer.querySelectorAll('img')).toHaveLength(0);
	},
});

/** A person who has not seen the introduction gets the welcome dialog, and skipping returns to `main`. */
export const UnseenIntroduction = meta.story({
	decorators: [
		applicationConfig({
			providers: [provideFakeSession({ ...BOARD_ME, introductionVersion: 0 })],
		}),
	],
	async play({ canvas, canvasElement }) {
		// The dialog's code loads on first need: give it time.
		const dialog = await canvas.findByRole(
			'dialog',
			{ name: t('welcome.title') },
			{ timeout: 5000 },
		);
		await expect(dialog.matches(':modal')).toBe(true);
		await expect(within(dialog).getByRole('button', { name: t('welcome.next') })).toHaveFocus();

		await userEvent.click(within(dialog).getByRole('button', { name: t('welcome.skip') }));

		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		// The focus moves when the dialog reports that it closed, a moment after it is gone.
		await waitFor(async () => expect(required(canvasElement.querySelector('main'))).toHaveFocus());
	},
});

/** A person who has seen it gets no dialog. */
export const SeenIntroduction = meta.story({
	async play({ canvas }) {
		await canvas.findByRole('navigation', { name: t('shell.navLabel') });
		await expect(canvas.queryByRole('dialog')).toBeNull();
	},
});
