/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IdentityResponse, MeResponse } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { PendingWork } from '#/auth/pending-work';
import { SessionStore } from '#/auth/session-store';
import { SignOut } from '#/auth/sign-out';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { I18n } from '#/i18n/i18n';
import { SETTINGS_STORAGE, SettingsStore } from '#/settings/settings-store';
import { FakeMediaQuery } from '#/settings/testing/fake-media-query';
import { Shell } from '#/shell/shell';

const EXAMPLE: IdentityResponse = {
	address: 'Musterstraße 1, 12345 Musterstadt',
	contactEmail: 'beirat@example.org',
};

/**
 * The sidebar state the frame shows.
 *
 * @param host - The element to search in.
 * @returns The `data-sidebar` value of `.wg-app`.
 */
function sidebarState(host: HTMLElement): string | undefined {
	const app = host.querySelector('.wg-app');
	assert(app instanceof HTMLElement);
	return app.dataset['sidebar'];
}

/**
 * The trimmed texts of the elements a selector finds.
 *
 * @param host - The element to search in.
 * @param selector - The CSS selector.
 * @returns The texts, in document order.
 */
function texts(host: HTMLElement, selector: string): string[] {
	return [...host.querySelectorAll(selector)].map((element) => element.textContent.trim());
}

/**
 * The button a label names.
 *
 * @param host - The element to search in.
 * @param label - The `aria-label` of the button.
 * @returns The button.
 */
function topbarButton(host: HTMLElement, label: string): HTMLButtonElement {
	const button = host.querySelector(`.wg-topbar [aria-label="${label}"]`);
	assert(button instanceof HTMLButtonElement);
	return button;
}

/**
 * What a theme button shows.
 *
 * @param button - The theme button.
 * @returns Its pressed state and icon.
 */
function themeState(button: HTMLButtonElement): { icon?: string; pressed?: string } {
	const icon = button.querySelector('use')?.getAttribute('href')?.split('#')[1];
	return { icon, pressed: button.getAttribute('aria-pressed') ?? undefined };
}

// The test DOM knows the element, but not how to open it.
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	this.open = false;
}

describe(Shell, () => {
	const identity = signal<IdentityResponse | null>(null);

	beforeEach(() => {
		localStorage.clear();
		identity.set(null);
		vi.stubGlobal('matchMedia', () => new FakeMediaQuery(false));
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	/**
	 * Renders the shell for a person.
	 *
	 * @param me - The signed-in person.
	 * @returns The host element.
	 */
	async function render(me: MeResponse = BOARD_ME): Promise<HTMLElement> {
		await TestBed.configureTestingModule({
			imports: [Shell],
			providers: [
				provideRouter([]),
				provideFakeSession(me),
				{ provide: SETTINGS_STORAGE, useValue: localStorage },
				{ provide: AppVersion, useValue: { version: signal(null) } },
				{ provide: WegIdentity, useValue: { identity } },
			],
		}).compileComponents();
		const fixture = TestBed.createComponent(Shell);
		await fixture.whenStable();
		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		return host;
	}

	it('switches the text size', async () => {
		const host = await render();
		const button = topbarButton(host, 'Große Schrift');
		const settings = TestBed.inject(SettingsStore);

		expect(button.textContent.trim()).toBe('Aa');
		expect(button.getAttribute('aria-pressed')).toBe('false');

		button.click();
		TestBed.tick();

		expect(settings.textSize()).toBe('large');
		expect(button.getAttribute('aria-pressed')).toBe('true');

		button.click();

		expect(settings.textSize()).toBe('normal');
	});

	it('switches between light and dark explicitly', async () => {
		const host = await render();
		const button = topbarButton(host, 'Dunkles Design');
		const settings = TestBed.inject(SettingsStore);

		expect(themeState(button)).toStrictEqual({ icon: 'moon', pressed: 'false' });

		button.click();
		TestBed.tick();

		expect(settings.theme()).toBe('dark');
		expect(themeState(button)).toStrictEqual({ icon: 'sun', pressed: 'true' });

		button.click();

		expect(settings.theme()).toBe('light');
	});

	it('switches a device-following dark theme to light', async () => {
		vi.stubGlobal('matchMedia', () => new FakeMediaQuery(true));
		const host = await render();
		const button = topbarButton(host, 'Dunkles Design');
		const settings = TestBed.inject(SettingsStore);

		expect(settings.theme()).toBe('system');
		expect(button.getAttribute('aria-pressed')).toBe('true');

		button.click();

		expect(settings.theme()).toBe('light');
	});

	it('links the help from the top bar, with its word as the name', async () => {
		const host = await render();

		const link = host.querySelector('.wg-topbar a.shell-help');
		assert(link instanceof HTMLAnchorElement);

		expect(link.getAttribute('href')).toBe('/hilfe');
		expect(link.querySelector('.wg-sr')?.textContent).toBe('Hilfe');
		expect(link.querySelector('wg-icon')).not.toBeNull();
	});

	it('links the avatar to the settings', async () => {
		const host = await render();

		const link = host.querySelector('.wg-topbar a.wg-iconbtn[href="/einstellungen"]');
		assert(link instanceof HTMLAnchorElement);

		expect(link.getAttribute('href')).toBe('/einstellungen');
		expect(link.hasAttribute('aria-label')).toBe(false);
		expect(link.querySelector('.wg-sr')?.textContent).toBe('Deine Einstellungen');
		expect(link.querySelector('.wg-avatar.wg-avatar--s[aria-hidden="true"]')?.textContent).toBe(
			'EB',
		);
	});

	it('names the top bar brand link', async () => {
		const host = await render();

		const link = host.querySelector('.wg-topbar a.wg-topbar__brand');
		assert(link instanceof HTMLAnchorElement);

		expect(link.getAttribute('aria-label')).toBe('WEGweiser, zur Übersicht');
		expect(link.getAttribute('href')).toBe('/');
	});

	it('hides the app icons of the sidebar brand from assistive technology', async () => {
		const host = await render();

		const images = [...host.querySelectorAll('.wg-sidebar__brand img')];

		expect(images.map((image) => image.getAttribute('alt'))).toStrictEqual(['', '']);
		expect(images.map((image) => image.getAttribute('src'))).toStrictEqual([
			'logos/WEGweiser-App-Icon-hell.svg',
			'logos/WEGweiser-App-Icon-dunkel.svg',
		]);
	});

	it('has no primary action and no divider', async () => {
		const host = await render();

		expect(host.querySelectorAll('.wg-topbar .wg-btn--primary, .wg-topbar__divider')).toHaveLength(
			0,
		);
	});

	it('renders the WEGweiser wordmark', async () => {
		const host = await render();

		expect(host.querySelector('.wg-wordmark')?.textContent).toBe('WEGweiser');
		expect(host.querySelector('.wg-wordmark__weiser')?.textContent).toBe('weiser');
	});

	it('shows a person without users.manage only the Beirat group', async () => {
		const host = await render();

		expect(texts(host, '.wg-sidebar__label')).toStrictEqual(['Beirat']);
		expect(texts(host, '#sidebar-nav a')).toStrictEqual([
			'Übersicht',
			'Meine Aufgaben',
			'Projekte',
			'Dienstleister',
		]);
		expect(texts(host, '[data-tour="providers"]')).toStrictEqual(['Dienstleister']);
		expect(texts(host, '.wg-tabbar a')).toStrictEqual(['Übersicht', 'Projekte', 'Einstellungen']);
	});

	it('shows an admin the Verwaltung group with Personen', async () => {
		const host = await render(ADMIN_ME);

		expect(texts(host, '.wg-sidebar__label')).toStrictEqual(['Beirat', 'Verwaltung']);
		expect(texts(host, '.wg-tabbar a')).toStrictEqual([
			'Übersicht',
			'Projekte',
			'Personen',
			'Einstellungen',
		]);
	});

	it('names each list by its group title', async () => {
		const host = await render(ADMIN_ME);

		const groups = [...host.querySelectorAll('.wg-sidebar__group')];
		const labelIds = groups.map((group) => group.querySelector('.wg-sidebar__label')?.id);
		const listLabels = groups.map((group) =>
			group.querySelector('ul')?.getAttribute('aria-labelledby'),
		);

		expect(groups).toHaveLength(2);
		expect(listLabels).toStrictEqual(labelIds);
		expect(new Set(labelIds).size).toBe(2);
	});

	it('shows the person in the user card and signs out', async () => {
		const host = await render();
		const signOut = vi.spyOn(TestBed.inject(SessionStore), 'signOut');

		const button = host.querySelector('.wg-sidebar__user [aria-label="Abmelden"]');
		assert(button instanceof HTMLButtonElement);
		button.click();

		expect(host.querySelector('.wg-sidebar__user strong')?.textContent).toBe(BOARD_ME.name);
		expect(host.querySelector('.wg-sidebar__user small')?.textContent).toBe('Beirat');
		expect(host.querySelector('.wg-sidebar__user .wg-avatar')?.textContent).toBe('EB');
		expect(signOut).toHaveBeenCalledOnce();
	});

	it('asks in a dialog before it signs out while something is sending', async () => {
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
		const host = await render();
		TestBed.inject(PendingWork).watch(() => true);
		const signOut = vi.spyOn(TestBed.inject(SessionStore), 'signOut');
		const button = host.querySelector<HTMLElement>('.wg-sidebar__user [aria-label="Abmelden"]');

		button?.click();
		await TestBed.inject(ApplicationRef).whenStable();

		expect(host.querySelector('dialog')?.open).toBe(true);
		expect(signOut).not.toHaveBeenCalled();

		host.querySelector<HTMLElement>('#sign-out-stay')?.click();
		await TestBed.inject(ApplicationRef).whenStable();

		expect(host.querySelector('dialog')).toBeNull();

		button?.click();
		await TestBed.inject(ApplicationRef).whenStable();
		host.querySelector<HTMLElement>('#sign-out-confirm')?.click();

		expect(signOut).toHaveBeenCalledOnce();
	});

	it('forgets the question when the session ends meanwhile', async () => {
		HTMLDialogElement.prototype.showModal = showModal;
		await render();
		TestBed.inject(PendingWork).watch(() => true);
		const leaving = TestBed.inject(SignOut);
		await leaving.request();
		const fixture = TestBed.createComponent(Shell);
		await fixture.whenStable();

		fixture.destroy();

		expect(leaving.asking()).toBe(false);
	});

	it('lists every role of the person', async () => {
		const host = await render({ ...BOARD_ME, roles: ['board', 'admin'] });

		expect(host.querySelector('.wg-sidebar__user small')?.textContent).toBe('Beirat, Admin');
	});

	it('follows a language switch in the role line', async () => {
		const host = await render({ ...BOARD_ME, roles: ['board', 'admin'] });

		await TestBed.inject(I18n).use('en');
		TestBed.tick();

		expect(host.querySelector('.wg-sidebar__user small')?.textContent).toBe(
			'Advisory board, Admin',
		);
	});

	it('labels the sidebar toggle and starts expanded', async () => {
		const host = await render();
		const toggle = host.querySelector('.wg-sidebar__toggle');
		assert(toggle instanceof HTMLButtonElement);

		expect(toggle.getAttribute('aria-label')).toBe('Seitenleiste');
		expect(toggle.getAttribute('aria-controls')).toBe('sidebar-nav');
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		expect(sidebarState(host)).toBe('expanded');
	});

	it('collapses the sidebar and keeps the choice', async () => {
		const host = await render();
		const toggle = host.querySelector('.wg-sidebar__toggle');
		assert(toggle instanceof HTMLButtonElement);

		toggle.click();
		TestBed.tick();

		expect(sidebarState(host)).toBe('collapsed');
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		expect(toggle.getAttribute('aria-label')).toBe('Seitenleiste');
		expect(localStorage.getItem('wg.settings')).toContain('"sidebar":"collapsed"');
	});

	it('starts collapsed when the device keeps it so', async () => {
		localStorage.setItem('wg.settings', '{"sidebar":"collapsed"}');
		const host = await render();

		expect(sidebarState(host)).toBe('collapsed');
		expect(host.querySelector('.wg-sidebar__toggle')?.getAttribute('aria-expanded')).toBe('false');
	});

	it('builds on wg-app, not on the old shell', async () => {
		const host = await render();

		const body = host.querySelector('.wg-body');
		assert(body instanceof HTMLElement);

		expect(host.querySelectorAll('.wg-shell, .wg-nav, .shell-brand, .shell-account')).toHaveLength(
			0,
		);
		expect(body.querySelector('main#main.wg-content')).not.toBeNull();
		expect([...body.children].slice(-3).map((child) => child.tagName)).toStrictEqual([
			'MAIN',
			'FOOTER',
			'NAV',
		]);
	});

	it('leaves the identity and the footer logo out until the values are loaded', async () => {
		const host = await render();

		expect(host.querySelector('footer')?.textContent).not.toContain(EXAMPLE.contactEmail);
		expect(host.querySelector('.wg-sidebar__brand')?.textContent).not.toContain(EXAMPLE.address);
		expect(host.querySelectorAll('footer img')).toHaveLength(0);
		expect(host.querySelector('.wg-sidebar__brand')?.getAttribute('aria-label')).toBe(
			'WEGweiser, zur Übersicht',
		);
		expect(host.querySelector('.wg-wordmark')).not.toBeNull();
	});

	it('shows the identity and the logo once the values are loaded', async () => {
		const host = await render();

		identity.set(EXAMPLE);
		TestBed.tick();

		expect(host.querySelector('footer')?.textContent).toContain(
			`Verwaltungsbeirat der WEG ${EXAMPLE.address} · ${EXAMPLE.contactEmail}`,
		);
		expect(host.querySelector('.wg-sidebar__brand small')?.textContent).toBe(EXAMPLE.address);
		expect(host.querySelector('.wg-sidebar__brand')?.getAttribute('aria-label')).toBe(
			`WEGweiser, ${EXAMPLE.address}, zur Übersicht`,
		);
		expect(host.querySelector('.wg-topbar__brand')?.getAttribute('aria-label')).toBe(
			'WEGweiser, zur Übersicht',
		);
		expect(host.querySelectorAll(`footer img[alt="Logo der WEG ${EXAMPLE.address}"]`)).toHaveLength(
			2,
		);
	});

	it('shows the texts in English after a language switch', async () => {
		const host = await render();

		identity.set(EXAMPLE);
		await TestBed.inject(I18n).use('en');
		TestBed.tick();

		const shown = {
			footer: host.querySelector('footer span')?.textContent,
			label: host.querySelector('#sidebar-nav')?.getAttribute('aria-label'),
			logos: host.querySelectorAll(`footer img[alt="Logo of the WEG ${EXAMPLE.address}"]`).length,
			signOut: host.querySelector('.wg-sidebar__user button')?.getAttribute('aria-label'),
			skipLink: host.querySelector('.skip-link')?.textContent,
		};

		expect(shown).toStrictEqual({
			footer: `Advisory board of the WEG ${EXAMPLE.address} · ${EXAMPLE.contactEmail}`,
			label: 'Main navigation',
			logos: 2,
			signOut: 'Sign out',
			skipLink: 'Skip to content',
		});
		expect(host.querySelector('#sidebar-nav')?.textContent).toContain('Overview');
	});
});
