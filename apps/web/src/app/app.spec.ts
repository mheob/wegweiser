import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IdentityResponse } from '@wegweiser/shared';
import { assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { App } from '#/app';

const EXAMPLE: IdentityResponse = {
	address: 'Musterstraße 1, 12345 Musterstadt',
	contactEmail: 'beirat@example.org',
	logoAlt: 'Logo der WEG Musterstraße 1',
};

describe(App, () => {
	const identity = signal<IdentityResponse | null>(null);

	beforeEach(async () => {
		identity.set(null);
		await TestBed.configureTestingModule({
			imports: [App],
			providers: [
				provideRouter([]),
				{ provide: AppVersion, useValue: { version: signal(null) } },
				{ provide: WegIdentity, useValue: { identity } },
			],
		}).compileComponents();
	});

	it('renders the WEGweiser wordmark in the shell', async () => {
		const fixture = TestBed.createComponent(App);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('.wg-wordmark')?.textContent).toBe('WEGweiser');
		expect(host.querySelector('.wg-wordmark__weiser')?.textContent).toBe('weiser');
	});

	it('leaves the identity and the logo out until the values are loaded', async () => {
		const fixture = TestBed.createComponent(App);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('footer')?.textContent).not.toContain(EXAMPLE.contactEmail);
		expect(host.querySelector('.wg-nav__brand')?.textContent).not.toContain(EXAMPLE.address);
		expect(host.querySelectorAll('img')).toHaveLength(0);
		expect(host.querySelector('.wg-wordmark')).not.toBeNull();
	});

	it('shows the identity and the logo once the values are loaded', async () => {
		const fixture = TestBed.createComponent(App);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		identity.set(EXAMPLE);
		await fixture.whenStable();

		expect(host.querySelector('footer')?.textContent).toContain(
			`Verwaltungsbeirat der WEG ${EXAMPLE.address} · ${EXAMPLE.contactEmail}`,
		);
		expect(host.querySelector('.wg-nav__brand')?.textContent).toContain(EXAMPLE.address);
		expect(host.querySelectorAll('img[alt="Logo der WEG Musterstraße 1"]')).toHaveLength(2);
	});
});
