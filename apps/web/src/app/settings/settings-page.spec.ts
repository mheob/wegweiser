import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { assert, describe, expect, it, vi } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { I18n } from '#/i18n/i18n';
import { LanguageChoice } from '#/i18n/language-choice';
import { OFFERED_LOCALES_TOKEN } from '#/i18n/offered-locales';
import { SettingsPage } from '#/settings/settings-page';
import { SETTINGS_STORAGE, SettingsStore } from '#/settings/settings-store';
import { provideNotificationSettings } from '#/settings/testing/fake-notification-settings';

describe(SettingsPage, () => {
	it('shows the stored choice and stores a new one', async () => {
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				provideFakeSession(BOARD_ME),
				provideNotificationSettings(),
				provideRouter([]),
			],
		});
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const radios = host.querySelectorAll<HTMLInputElement>('input[name="theme"]');

		expect(radios).toHaveLength(3);
		expect(radios[0]?.checked).toBe(true);

		radios[2]?.click();
		await fixture.whenStable();

		expect(TestBed.inject(SettingsStore).theme()).toBe('dark');
		expect(radios[2]?.checked).toBe(true);
	});

	it('shows the texts of the shown language', async () => {
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				provideFakeSession(BOARD_ME),
				provideNotificationSettings(),
				provideRouter([]),
			],
		});
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const texts = (): string[] => {
			const shown: string[] = [];
			for (const element of host.querySelectorAll('h1, a, legend, label.wg-check, p.wg-hint')) {
				shown.push(element.textContent.trim());
			}
			return shown;
		};

		expect(texts()).toContain('Einstellungen');
		expect(texts()).toContain('Wie das System');

		await TestBed.inject(I18n).use('en');
		await fixture.whenStable();

		expect(texts()).toStrictEqual([
			'Settings',
			'Sign-in and security',
			'Language',
			'Deutsch',
			'English',
			'Appearance',
			'Same as system',
			'Light',
			'Dark',
			'Text size',
			'Normal',
			'Large',
			'Appearance and text size apply to this device only.',
			'Notifications by e-mail',
			'At once',
			'An e-mail as soon as there is something new.',
			'Once a day at 7 a.m.',
			'One summary a day, only when there is something new.',
			'Off',
			'No notifications by e-mail.',
			'Applies on all devices. Invitations and new access links always come by e-mail.',
			'More in the help',
		]);
	});

	it('offers German and English', async () => {
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				provideFakeSession(BOARD_ME),
				provideNotificationSettings(),
				provideRouter([]),
			],
		});
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const radios = host.querySelectorAll<HTMLInputElement>('input[name="language"]');

		expect(radios).toHaveLength(2);
		expect(radios[0]?.value).toBe('de');
		expect(radios[1]?.value).toBe('en');
		expect(radios[0]?.checked).toBe(true);
		expect(radios[1]?.checked).toBe(false);
	});

	it('offers no language choice while only one language is offered', async () => {
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de'] },
				provideFakeSession(BOARD_ME),
				provideNotificationSettings(),
				provideRouter([]),
			],
		});
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('app-language-fieldset fieldset')).toBeNull();
		expect(host.querySelector('[role="alert"]')).toBeNull();
	});

	it('shows a problem text and keeps the language when the choice fails', async () => {
		const choose = vi.fn<LanguageChoice['choose']>().mockResolvedValue('failed');
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de', 'en'] },
				{ provide: LanguageChoice, useValue: { choose } },
				provideFakeSession(BOARD_ME),
				provideNotificationSettings(),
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

	it('says the language is saved when only its file could not be loaded', async () => {
		const choose = vi.fn<LanguageChoice['choose']>().mockResolvedValue('saved-not-shown');
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				{ provide: LanguageChoice, useValue: { choose } },
				provideFakeSession(BOARD_ME),
				provideNotificationSettings(),
				provideRouter([]),
			],
		});
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		host.querySelector<HTMLInputElement>('input[name="language"][value="en"]')?.click();
		await fixture.whenStable();

		const alert = host.querySelector('[role="alert"]');

		expect(alert?.textContent).toContain('gespeichert');
		expect(alert?.textContent).not.toContain('nicht gewechselt');

		// The language arrives later (the session reload applies it): the text goes away.
		await TestBed.inject(I18n).use('en');
		await fixture.whenStable();

		expect(host.querySelector('[role="alert"]')).toBeNull();
	});

	it('clears the problem text after a choice that works', async () => {
		const choose = vi
			.fn<LanguageChoice['choose']>()
			.mockResolvedValueOnce('failed')
			.mockResolvedValueOnce('applied');
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				{ provide: OFFERED_LOCALES_TOKEN, useValue: ['de', 'en'] },
				{ provide: LanguageChoice, useValue: { choose } },
				provideFakeSession(BOARD_ME),
				provideNotificationSettings(),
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

	it('names the signed-in person and signs out', async () => {
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				provideFakeSession(BOARD_ME),
				provideNotificationSettings(),
				provideRouter([]),
			],
		});
		const signOut = vi.spyOn(TestBed.inject(SessionStore), 'signOut');
		const fixture = TestBed.createComponent(SettingsPage);
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);
		const button = host.querySelector('.settings-account button');
		assert(button instanceof HTMLButtonElement);
		button.click();

		expect(host.querySelector('.settings-account p')?.textContent).toBe(
			'Angemeldet als Erika Beispiel',
		);
		expect(button.textContent.trim()).toBe('Abmelden');
		expect(signOut).toHaveBeenCalledOnce();
	});
});
