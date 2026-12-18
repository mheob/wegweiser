import { TestBed } from '@angular/core/testing';
import { createTranslator, germanTranslator, loadMessages } from '@wegweiser/shared';
import { encode } from 'uqr';
import { assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { QrCodeComponent } from '#/auth/qr-code';
import { I18n } from '#/i18n/i18n';
import { SETTINGS_STORAGE } from '#/settings/settings-store';

// cspell:disable-next-line
const URI = 'otpauth://totp/WEGweiser:max%40example.org?secret=ABC2DEF3GHI4JKL5&issuer=WEGweiser';

/**
 * Renders the component for a value.
 *
 * @param value - The text the QR code holds.
 * @returns The rendered element.
 */
async function render(value: string): Promise<HTMLElement> {
	const fixture = TestBed.createComponent(QrCodeComponent);
	fixture.componentRef.setInput('value', value);
	await fixture.whenStable();
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	return host;
}

describe(QrCodeComponent, () => {
	beforeEach(() => {
		TestBed.configureTestingModule({ providers: [{ provide: SETTINGS_STORAGE, useValue: null }] });
	});

	it('renders one square per dark module', async () => {
		const host = await render(URI);
		const dark = encode(URI).data.flat().filter(Boolean).length;

		expect(dark).toBeGreaterThan(0);
		expect(host.querySelectorAll('svg rect')).toHaveLength(dark);
	});

	it('has an accessible name', async () => {
		const host = await render(URI);
		const image = host.querySelector('svg');

		expect(image?.getAttribute('role')).toBe('img');
		expect(image?.getAttribute('aria-label')).toBe(germanTranslator('auth.qrAlt'));
	});

	it('names the code in the language shown and follows a switch', async () => {
		const english = createTranslator('en', await loadMessages('en'));
		const fixture = TestBed.createComponent(QrCodeComponent);
		fixture.componentRef.setInput('value', URI);
		await fixture.whenStable();
		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const label = (): string | null | undefined =>
			host.querySelector('svg')?.getAttribute('aria-label');

		expect(label()).toBe(germanTranslator('auth.qrAlt'));

		await TestBed.inject(I18n).use('en');
		await fixture.whenStable();

		expect(label()).toBe(english('auth.qrAlt'));
		expect(label()).not.toBe(germanTranslator('auth.qrAlt'));
	});

	it('draws without script or markup injection', async () => {
		const host = await render(URI);

		expect(host.querySelector('script, foreignObject')).toBeNull();
		expect(host.querySelector('svg')?.getAttribute('viewBox')).toMatch(/^0 0 \d+ \d+$/u);
	});
});
