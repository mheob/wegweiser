import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IdentityResponse } from '@wegweiser/shared';
import { assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { I18n } from '#/i18n/i18n';
import { Shell } from '#/shell/shell';

const EXAMPLE: IdentityResponse = {
	address: 'Musterstraße 1, 12345 Musterstadt',
	contactEmail: 'beirat@example.org',
};

describe(Shell, () => {
	const identity = signal<IdentityResponse | null>(null);

	beforeEach(async () => {
		identity.set(null);
		await TestBed.configureTestingModule({
			imports: [Shell],
			providers: [
				provideRouter([]),
				provideFakeSession(BOARD_ME),
				{ provide: AppVersion, useValue: { version: signal(null) } },
				{ provide: WegIdentity, useValue: { identity } },
			],
		}).compileComponents();
	});

	it('renders the WEGweiser wordmark', async () => {
		const fixture = TestBed.createComponent(Shell);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('.wg-wordmark')?.textContent).toBe('WEGweiser');
		expect(host.querySelector('.wg-wordmark__weiser')?.textContent).toBe('weiser');
	});

	it('shows the name of the person and a sign-out button, and no admin item', async () => {
		const fixture = TestBed.createComponent(Shell);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('nav .shell-account')?.textContent).toContain(BOARD_ME.name);
		expect(host.querySelector('nav .shell-account button')?.textContent.trim()).toBe('Abmelden');
		expect(host.querySelector('nav')?.textContent).not.toContain('Personen');
	});

	it('leaves the identity and the logo out until the values are loaded', async () => {
		const fixture = TestBed.createComponent(Shell);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('footer')?.textContent).not.toContain(EXAMPLE.contactEmail);
		expect(host.querySelector('.wg-nav__brand')?.textContent).not.toContain(EXAMPLE.address);
		expect(host.querySelectorAll('img')).toHaveLength(0);
		expect(host.querySelector('.wg-wordmark')).not.toBeNull();
	});

	it('shows the identity and the logo once the values are loaded', async () => {
		const fixture = TestBed.createComponent(Shell);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		identity.set(EXAMPLE);
		await fixture.whenStable();

		expect(host.querySelector('footer')?.textContent).toContain(
			`Verwaltungsbeirat der WEG ${EXAMPLE.address} · ${EXAMPLE.contactEmail}`,
		);
		expect(host.querySelector('.wg-nav__brand')?.textContent).toContain(EXAMPLE.address);
		expect(host.querySelectorAll(`img[alt="Logo der WEG ${EXAMPLE.address}"]`)).toHaveLength(2);
	});

	it('shows the texts in English after a language switch', async () => {
		const fixture = TestBed.createComponent(Shell);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		identity.set(EXAMPLE);
		await TestBed.inject(I18n).use('en');
		await fixture.whenStable();

		const shown = {
			footer: host.querySelector('footer span')?.textContent,
			label: host.querySelector('nav')?.getAttribute('aria-label'),
			logos: host.querySelectorAll(`img[alt="Logo of the WEG ${EXAMPLE.address}"]`).length,
			signOut: host.querySelector('nav .shell-account button')?.textContent.trim(),
			skipLink: host.querySelector('.skip-link')?.textContent,
		};

		expect(shown).toStrictEqual({
			footer: `Advisory board of the WEG ${EXAMPLE.address} · ${EXAMPLE.contactEmail}`,
			label: 'Main navigation',
			logos: 2,
			signOut: 'Sign out',
			skipLink: 'Skip to content',
		});
		expect(host.querySelector('nav')?.textContent).toContain('Overview');
	});
});
