import { enum as zodEnum } from 'zod/mini';

/** Every language the app has a catalog for. German is the source and the fallback. */
export const LOCALES = ['de', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'de';

/** The languages people can choose. Alex decided on 2026-12-18 that the app starts with these. */
export const OFFERED_LOCALES: readonly Locale[] = ['de', 'en'];

/** Each language in its own language, never translated. */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = {
	de: 'Deutsch',
	en: 'English',
};

export const localeSchema = zodEnum(LOCALES);

/**
 * @param value - Anything, for example a stored or sent language code.
 * @returns Whether the value is a language the app has a catalog for.
 */
export function isLocale(value: unknown): value is Locale {
	return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/**
 * Chooses a language from an ordered list of candidates such as `navigator.languages`.
 *
 * @param candidates - Language tags, best first, for example `['fr-FR', 'en-GB']`.
 * @param offered - The languages to choose from.
 * @returns The first candidate whose language (the part before `-` or `_`, in lower case) is
 *   offered, or German.
 */
export function pickLocale(
	candidates: readonly string[],
	offered: readonly Locale[] = OFFERED_LOCALES,
): Locale {
	for (const candidate of candidates) {
		const language = candidate.toLowerCase().split(/[-_]/u, 1)[0];
		if (isLocale(language) && offered.includes(language)) {
			return language;
		}
	}
	return DEFAULT_LOCALE;
}
