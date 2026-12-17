import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { assert, describe, expect, it, vi } from 'vite-plus/test';

import { I18n } from '#/i18n/i18n';
import { LanguageChoice } from '#/i18n/language-choice';
import { OFFERED_LOCALES_TOKEN } from '#/i18n/offered-locales';
import { SettingsPage } from '#/settings/settings-page';
import { SETTINGS_STORAGE, SettingsStore } from '#/settings/settings-store';

describe(SettingsPage, () => {
	it('shows the stored choice and stores a new one', async () => {
		TestBed.configureTestingModule({
			providers: [{ provide: SETTINGS_STORAGE, useValue: null }, provideRouter([])],
		});
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const radios = host.querySelectorAll<HTMLInputElement>('input[type="radio"]');

		expect(radios).toHaveLength(5);
		expect(radios[0]?.checked).toBe(true);

		radios[2]?.click();
		await fixture.whenStable();

		expect(TestBed.inject(SettingsStore).theme()).toBe('dark');
		expect(radios[2]?.checked).toBe(true);
	});

	it('offers no language choice while only one language is offered', async () => {
		TestBed.configureTestingModule({
			providers: [{ provide: SETTINGS_STORAGE, useValue: null }, provideRouter([])],
		});
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('app-language-fieldset fieldset')).toBeNull();
		expect(host.querySelector('[role="alert"]')).toBeNull();
	});

	it('shows a problem text and keeps the language when the choice fails', async () => {
		const choose = vi.fn<LanguageChoice['choose']>().mockResolvedValue(false);
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de', 'en'] },
				{ provide: LanguageChoice, useValue: { choose } },
				provideRouter([]),
			],
		});
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const english = host.querySelector<HTMLInputElement>('input[name="language"][value="en"]');
		const german = host.querySelector<HTMLInputElement>('input[name="language"][value="de"]');

		english?.click();
		await fixture.whenStable();

		expect(choose).toHaveBeenCalledExactlyOnceWith('en');
		expect(host.querySelector('[role="alert"]')?.textContent).toContain(
			'Die Sprache konnte nicht gewechselt werden',
		);
		expect(TestBed.inject(I18n).locale()).toBe('de');
		// The radios show the language in use, not the refused pick.
		expect(german?.checked).toBe(true);
		expect(english?.checked).toBe(false);
	});

	it('clears the problem text after a choice that works', async () => {
		const choose = vi
			.fn<LanguageChoice['choose']>()
			.mockResolvedValueOnce(false)
			.mockResolvedValueOnce(true);
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de', 'en'] },
				{ provide: LanguageChoice, useValue: { choose } },
				provideRouter([]),
			],
		});
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const english = host.querySelector<HTMLInputElement>('input[name="language"][value="en"]');

		english?.click();
		await fixture.whenStable();

		expect(host.querySelector('[role="alert"]')).not.toBeNull();

		english?.click();
		await fixture.whenStable();

		expect(host.querySelector('[role="alert"]')).toBeNull();
	});
});
