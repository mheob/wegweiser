import { TestBed } from '@angular/core/testing';
import type { Locale } from '@wegweiser/shared';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { I18n, MESSAGE_LOADER } from '#/i18n/i18n';
import { LanguageChoice } from '#/i18n/language-choice';
import { LocaleApi } from '#/i18n/locale-api';
import { SETTINGS_STORAGE, SettingsStore } from '#/settings/settings-store';

type Save = (locale: Locale) => Promise<boolean>;

/**
 * Sets up the service with a fake API and a fake session.
 *
 * @param me - The signed-in person, or `null`.
 * @param save - The answer of the API.
 * @param loader - Replaces the loader of the language files, to fail a load.
 * @returns The service and what it works with.
 */
/* oxlint-disable typescript/prefer-readonly-parameter-types -- example data and mocks of a spec */
function setup(
	me: typeof BOARD_ME | null,
	save: Save,
	loader?: ReturnType<typeof vi.fn>,
): {
	choice: LanguageChoice;
	i18n: I18n;
	session: FakeSession;
	settings: SettingsStore;
	saved: Save;
} {
	const session = new FakeSession(me);
	const saved = vi.fn<Save>(save);
	TestBed.configureTestingModule({
		providers: [
			{ provide: SETTINGS_STORAGE, useValue: null },
			{ provide: SessionStore, useValue: session },
			{ provide: LocaleApi, useValue: { save: saved } },
			...(loader ? [{ provide: MESSAGE_LOADER, useValue: loader }] : []),
		],
	});
	return {
		choice: TestBed.inject(LanguageChoice),
		i18n: TestBed.inject(I18n),
		saved,
		session,
		settings: TestBed.inject(SettingsStore),
	};
}
/* oxlint-enable typescript/prefer-readonly-parameter-types */

describe(LanguageChoice, () => {
	beforeEach(() => {
		document.documentElement.lang = 'de';
	});

	it('signed out: uses and remembers the language', async () => {
		const { choice, i18n, saved, settings } = setup(null, vi.fn<Save>().mockResolvedValue(true));

		await expect(choice.choose('en')).resolves.toBe('applied');

		expect(i18n.locale()).toBe('en');
		expect(settings.language()).toBe('en');
		expect(saved).not.toHaveBeenCalled();
	});

	it('signed out: a language file that cannot be loaded changes nothing', async () => {
		const { choice, i18n, saved, settings } = setup(
			null,
			vi.fn<Save>().mockResolvedValue(true),
			vi.fn().mockRejectedValue(new Error('offline')),
		);

		await expect(choice.choose('en')).resolves.toBe('failed');

		expect(i18n.locale()).toBe('de');
		expect(settings.language()).toBeNull();
		expect(saved).not.toHaveBeenCalled();
	});

	it('signed in: saves first, then switches', async () => {
		const events: string[] = [];
		const { choice, i18n, session, settings } = setup(BOARD_ME, async () => {
			// At this moment nothing has changed yet.
			events.push(`save (shown ${i18n.locale()}, device ${String(settings.language())})`);
			await Promise.resolve();
			return true;
		});
		session.onRefresh = () => {
			events.push(`refresh (shown ${i18n.locale()})`);
		};

		await expect(choice.choose('en')).resolves.toBe('applied');

		expect(events).toStrictEqual(['save (shown de, device null)', 'refresh (shown en)']);
		expect(i18n.locale()).toBe('en');
		expect(settings.language()).toBe('en');
		expect(session.refreshes).toBe(1);
	});

	it('signed in: a refused save changes nothing and answers false', async () => {
		const { choice, i18n, session, settings } = setup(
			BOARD_ME,
			vi.fn<Save>().mockResolvedValue(false),
		);
		settings.setLanguage('de');

		await expect(choice.choose('en')).resolves.toBe('failed');

		expect(i18n.locale()).toBe('de');
		expect(document.documentElement.lang).toBe('de');
		expect(settings.language()).toBe('de');
		expect(session.refreshes).toBe(0);
	});

	it('signed in: says saved but not shown when the language file cannot be loaded', async () => {
		const { choice, i18n, settings } = setup(
			BOARD_ME,
			vi.fn<Save>().mockResolvedValue(true),
			vi.fn().mockRejectedValue(new Error('offline')),
		);

		await expect(choice.choose('en')).resolves.toBe('saved-not-shown');

		// The server holds English now; the device copy follows it, the page stays as it is.
		expect(settings.language()).toBe('en');
		expect(i18n.locale()).toBe('de');
	});

	it('handles quick picks one after the other', async () => {
		const order: string[] = [];
		const { choice, i18n } = setup(BOARD_ME, async (locale) => {
			order.push(`save ${locale}`);
			await Promise.resolve();
			order.push(`saved ${locale}`);
			return true;
		});

		const first = choice.choose('en');
		const second = choice.choose('de');
		await Promise.all([first, second]);

		expect(order).toStrictEqual(['save en', 'saved en', 'save de', 'saved de']);
		expect(i18n.locale()).toBe('de');
	});
});
