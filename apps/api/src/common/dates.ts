const BERLIN_DATE = new Intl.DateTimeFormat('de-DE', {
	day: '2-digit',
	month: '2-digit',
	timeZone: 'Europe/Berlin',
	year: 'numeric',
});

/**
 * A date as the app shows an expiry: always a concrete day in Berlin time, never "in 7 days".
 *
 * @param date - The point in time.
 * @returns The day in Berlin as `dd.MM.yyyy`, for example `08.01.2027`.
 */
export function formatBerlinDate(date: Readonly<Date>): string {
	return BERLIN_DATE.format(date);
}
