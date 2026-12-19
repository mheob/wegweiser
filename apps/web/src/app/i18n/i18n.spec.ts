import { TestBed } from '@angular/core/testing';
import { createTranslator, getTranslator, type Locale, type MessageKey } from '@wegweiser/shared';
import { firstValueFrom, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { I18n, MESSAGE_LOADER } from '#/i18n/i18n';
import { SETTINGS_STORAGE } from '#/settings/settings-store';

const KEY = 'wg.settings';
const BOARD: MessageKey = 'roles.board';

type Loader = (locale: Locale) => ReturnType<typeof getTranslator>;

/**
 * Creates the service.
 *
 * @param loader - Replaces the message loader when given.
 * @returns The service.
 */
function createI18n(loader?: Loader): I18n {
	TestBed.configureTestingModule({
		providers: [
			{ provide: SETTINGS_STORAGE, useValue: localStorage },
			...(loader ? [{ provide: MESSAGE_LOADER, useValue: loader }] : []),
		],
	});
	return TestBed.inject(I18n);
}

describe(I18n, () => {
	beforeEach(() => {
		localStorage.clear();
		document.documentElement.lang = 'de';
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('starts in German', () => {
		const i18n = createI18n();

		expect(i18n.locale()).toBe('de');
		expect(i18n.translate(BOARD)).toBe('Beirat');
	});

	it('speaks du before anyone signs in', () => {
		expect(createI18n().translate('auth.setup.lead')).toBe(
			'Wie möchtest du dich künftig anmelden?',
		);
	});

	it('use switches the texts and html lang', async () => {
		const i18n = createI18n();

		await expect(i18n.use('en')).resolves.toBe(true);

		expect(i18n.locale()).toBe('en');
		expect(i18n.translate(BOARD)).toBe('Advisory board');
		expect(document.documentElement.lang).toBe('en');
	});

	it('use switches back', async () => {
		const i18n = createI18n();
		await i18n.use('en');

		await expect(i18n.use('de')).resolves.toBe(true);

		expect(i18n.translate(BOARD)).toBe('Beirat');
		expect(document.documentElement.lang).toBe('de');
	});

	it('ignores an older load that arrives after a newer one', async () => {
		const englishArrives = new Subject<string>();
		const gates: Record<Locale, () => Promise<string>> = {
			de: vi.fn<() => Promise<string>>().mockResolvedValue('de'),
			en: async () => firstValueFrom(englishArrives),
		};
		const loader: Loader = async (locale) => {
			await gates[locale]();
			return getTranslator(locale);
		};
		const i18n = createI18n(loader);

		const first = i18n.use('en');
		const second = i18n.use('de');

		await expect(second).resolves.toBe(true);

		englishArrives.next('en');

		await expect(first).resolves.toBe(false);

		expect(i18n.locale()).toBe('de');
		expect(document.documentElement.lang).toBe('de');
	});

	it('keeps the language when a file cannot be loaded', async () => {
		const i18n = createI18n(vi.fn<Loader>().mockRejectedValue(new Error('offline')));

		await expect(i18n.use('en')).resolves.toBe(false);

		expect(i18n.locale()).toBe('de');
		expect(i18n.translate(BOARD)).toBe('Beirat');
		expect(document.documentElement.lang).toBe('de');
	});

	it('init takes the stored language', async () => {
		localStorage.setItem(KEY, '{"language":"en"}');
		const i18n = createI18n();

		await i18n.init();

		expect(i18n.locale()).toBe('en');
		expect(i18n.translate(BOARD)).toBe('Advisory board');
	});

	it.each([
		['an English browser', ['en-GB', 'de'], 'en'],
		['a German browser', ['de-DE', 'en'], 'de'],
		['an unknown browser language', ['fr-FR', 'it'], 'de'],
	] as const)('init follows %s when nothing is stored', async (_name, languages, expected) => {
		vi.stubGlobal('navigator', { languages });
		const i18n = createI18n();

		await i18n.init();

		expect(i18n.locale()).toBe(expected);
		expect(document.documentElement.lang).toBe(expected);
	});

	it('init prefers the stored language to the browser language', async () => {
		localStorage.setItem(KEY, '{"language":"de"}');
		vi.stubGlobal('navigator', { languages: ['en-GB'] });
		const i18n = createI18n();

		await i18n.init();

		expect(i18n.locale()).toBe('de');
	});

	it('adds the form of address', async () => {
		const messages = {
			[BOARD]: '{form, select, du {Dein Beirat} Sie {Ihr Beirat} other {Beirat}}',
		};
		const i18n = createI18n(vi.fn<Loader>().mockResolvedValue(createTranslator('de', messages)));
		await i18n.use('de');
		const key = BOARD;

		i18n.setForm('du');

		expect(i18n.translate(key)).toBe('Dein Beirat');

		i18n.setForm('Sie');

		expect(i18n.translate(key)).toBe('Ihr Beirat');
		expect(i18n.translate(key, { form: 'du' })).toBe('Dein Beirat');
	});
});
