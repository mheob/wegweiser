import { describe, expect, it } from 'vite-plus/test';

import {
	DEFAULT_LOCALE,
	isLocale,
	LOCALE_NAMES,
	LOCALES,
	localeSchema,
	OFFERED_LOCALES,
	pickLocale,
} from '#/index';

describe(pickLocale, () => {
	it('picks the first candidate whose language is offered', () => {
		expect(pickLocale(['fr-FR', 'EN_gb', 'de'], ['de', 'en'])).toBe('en');
	});

	it('matches on the language, not the region', () => {
		expect(pickLocale(['de-AT'], ['de', 'en'])).toBe('de');
	});

	it('falls back to German for nothing, garbage or a language that is not offered', () => {
		expect(pickLocale([])).toBe('de');
		expect(pickLocale(['', '*', 'x'])).toBe('de');
		expect(pickLocale(['en-GB'])).toBe('de'); // English is not offered by default
	});
});

describe(isLocale, () => {
	it('knows a language only if it is in LOCALES', () => {
		expect(isLocale('en')).toBe(true);
		expect(isLocale('xx')).toBe(false);
		expect(isLocale(null)).toBe(false);
		expect(isLocale(42)).toBe(false);
	});
});

describe('languages', () => {
	it('keeps German as the default and offers only German', () => {
		expect(LOCALES).toStrictEqual(['de', 'en']);
		expect(DEFAULT_LOCALE).toBe('de');
		expect(OFFERED_LOCALES).toStrictEqual(['de']);
	});

	it('names each language in its own language', () => {
		expect(LOCALE_NAMES).toStrictEqual({ de: 'Deutsch', en: 'English' });
	});

	it('validates a language with the schema', () => {
		expect(localeSchema.safeParse('en').success).toBe(true);
		expect(localeSchema.safeParse('xx').success).toBe(false);
	});
});
