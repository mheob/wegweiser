import { formatBerlinDate, type Locale } from '@wegweiser/shared';

const BERLIN_DAY = new Intl.DateTimeFormat('en-CA', {
	day: '2-digit',
	month: '2-digit',
	timeZone: 'Europe/Berlin',
	year: 'numeric',
});

/**
 * @param now - The point in time.
 * @returns The day it is in Berlin, as due dates are written: `2027-01-08`.
 */
function todayInBerlin(now: Readonly<Date>): string {
	const parts = BERLIN_DAY.formatToParts(now);
	const part = (type: Intl.DateTimeFormatPartTypes): string =>
		parts.find((entry: Readonly<Intl.DateTimeFormatPart>) => entry.type === type)?.value ?? '';
	return `${part('year')}-${part('month')}-${part('day')}`;
}

/**
 * @param due - A due date as `YYYY-MM-DD`, or none.
 * @param today - Today in the same form.
 * @returns Whether the day has passed. A task due today is not overdue.
 */
function isOverdue(due: string | null, today: string): boolean {
	return due !== null && due < today;
}

/**
 * @param due - A due date as `YYYY-MM-DD`.
 * @param locale - The language.
 * @returns The date as people read it, such as `08.01.2027`.
 */
function formatDue(due: string, locale: Locale): string {
	// At noon it is the same day in Berlin.
	return formatBerlinDate(new Date(`${due}T12:00:00Z`), locale);
}

export { formatDue, isOverdue, todayInBerlin };
