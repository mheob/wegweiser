import type { Locale } from '#/i18n/locales';

const INTL_TAGS: Readonly<Record<Locale, string>> = {
	de: 'de-DE',
	en: 'en-GB',
};

const BERLIN_DATES: Readonly<Record<Locale, Intl.DateTimeFormat>> = {
	de: new Intl.DateTimeFormat(INTL_TAGS.de, {
		day: '2-digit',
		month: '2-digit',
		timeZone: 'Europe/Berlin',
		year: 'numeric',
	}),
	// A numeric English date is ambiguous (08/01/2027), so the month is written out.
	en: new Intl.DateTimeFormat(INTL_TAGS.en, {
		day: 'numeric',
		month: 'long',
		timeZone: 'Europe/Berlin',
		year: 'numeric',
	}),
};

const BERLIN_TIME = new Intl.DateTimeFormat(INTL_TAGS.de, {
	hour: '2-digit',
	hourCycle: 'h23',
	minute: '2-digit',
	timeZone: 'Europe/Berlin',
});

/**
 * A date as the app shows it: a concrete day in Berlin time, never "in 7 days".
 *
 * @param date - The point in time.
 * @param locale - The language to write it in.
 * @returns The day in Berlin: `08.01.2027` in German, `8 January 2027` in English.
 */
export function formatBerlinDate(date: Readonly<Date>, locale: Locale): string {
	return BERLIN_DATES[locale].format(date);
}

/**
 * A point in time as the app shows it: the day and the time in Berlin.
 *
 * @param date - The point in time.
 * @param locale - The language to write it in.
 * @returns `08.01.2027, 11:05` in German, `8 January 2027, 11:05` in English.
 */
export function formatBerlinDateTime(date: Readonly<Date>, locale: Locale): string {
	return `${formatBerlinDate(date, locale)}, ${BERLIN_TIME.format(date)}`;
}

/**
 * @param locale - A language of the app.
 * @returns The BCP 47 tag `Intl` formats with, for example `de-DE`.
 */
export function intlTag(locale: Locale): string {
	return INTL_TAGS[locale];
}
