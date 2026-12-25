const TIME_ZONE = 'Europe/Berlin';

// `en-CA` writes a date as `yyyy-MM-dd`.
const DATE_FORMAT = new Intl.DateTimeFormat('en-CA', {
	day: '2-digit',
	month: '2-digit',
	timeZone: TIME_ZONE,
	year: 'numeric',
});
const HOUR_FORMAT = new Intl.DateTimeFormat('en-GB', {
	hour: 'numeric',
	hourCycle: 'h23',
	timeZone: TIME_ZONE,
});

/** The hour in Berlin from which the daily digest goes out. */
export const DIGEST_LOCAL_HOUR = 7;

/**
 * @param date - An instant.
 * @returns Its day in Berlin, `yyyy-MM-dd`.
 */
export function berlinDate(date: Readonly<Date>): string {
	return DATE_FORMAT.format(date);
}

/**
 * @param date - An instant.
 * @returns Its hour in Berlin, 0 to 23.
 */
export function berlinHour(date: Readonly<Date>): number {
	return Number(HOUR_FORMAT.format(date));
}

/**
 * The end of what a digest covers: 07:00 in Berlin on the Berlin day of `now`. What comes later
 * waits for the next day.
 *
 * @param now - An instant.
 * @returns The instant of 07:00.
 */
export function berlinDigestCutoff(now: Readonly<Date>): Date {
	const day = berlinDate(now);
	// Berlin is two hours ahead of UTC in summer and one in winter.
	const summer = new Date(`${day}T0${String(DIGEST_LOCAL_HOUR - 2)}:00:00Z`);
	return berlinHour(summer) === DIGEST_LOCAL_HOUR
		? summer
		: new Date(`${day}T0${String(DIGEST_LOCAL_HOUR - 1)}:00:00Z`);
}
