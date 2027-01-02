// The rhythm of a maintenance entry. Days are `yyyy-MM-dd` strings, computed in UTC, so that no
// change of the clocks moves one.

import type { MaintenanceInterval } from '#/maintenance';

const MONTHS_PER_YEAR = 12;
const DAYS_PER_WEEK = 7;

const dayOf = (date: Readonly<Date>): string => date.toISOString().slice(0, 'yyyy-MM-dd'.length);

/**
 * @param date - A day.
 * @param days - A number of days; negative for the past.
 * @returns The day that many days later.
 */
function addDays(date: string, days: number): string {
	const moved = new Date(date);
	moved.setUTCDate(moved.getUTCDate() + days);
	return dayOf(moved);
}

/**
 * @param date - A day.
 * @param months - A number of calendar months.
 * @returns The same day of that month, or its last day when it has no such day.
 */
function addMonths(date: string, months: number): string {
	const start = new Date(date);
	const moved = new Date(start);
	moved.setUTCMonth(moved.getUTCMonth() + months);
	// The day rolled into the month after: day 0 is the last day of the month before.
	if (moved.getUTCDate() !== start.getUTCDate()) moved.setUTCDate(0);
	return dayOf(moved);
}

/**
 * Counted from the start each time, never from the date before, so that the end of a month does
 * not drift.
 *
 * @param start - The first day of the rhythm.
 * @param interval - How often.
 * @param n - Which date, 0 for the start itself.
 * @returns The n-th date of the rhythm; the start alone for `once`.
 */
function rhythmDate(start: string, interval: MaintenanceInterval, n: number): string {
	if (interval.unit === 'once') return start;
	const { count, unit } = interval;
	if (unit === 'week') return addDays(start, n * count * DAYS_PER_WEEK);
	return addMonths(start, n * count * (unit === 'year' ? MONTHS_PER_YEAR : 1));
}

/** What the rhythm says when a date is done or dropped. */
interface Continuation {
	/** Null for `once`. */
	next: string | null;
	/** The dates after the closed one that have passed meanwhile. */
	skipped: string[];
}

interface ContinueRhythmInput {
	readonly start: string;
	readonly interval: MaintenanceInterval;
	/** The due date of the date that is closed, as `countedDue` says. */
	readonly due: string;
	/** The day it was done or dropped. */
	readonly closedOn: string;
}

/**
 * A new interval starts the rhythm at the open date as it was moved. Its original day, when later,
 * would hide the dates of the new rhythm up to then.
 *
 * @param rhythmStart - The first day of the rhythm.
 * @param date - A date of the entry.
 * @param date.due - The day it is due, as it was last moved.
 * @param date.originalDue - The day the rhythm gave it.
 * @returns The due date the rhythm continues from when the date is closed. A next date comes after
 *   it, and after the day of the closing.
 */
function countedDue(
	rhythmStart: string,
	date: { readonly due: string; readonly originalDue: string },
): string {
	return rhythmStart === date.due ? date.due : date.originalDue;
}

/**
 * A new interval or a next date a person chose sets the start of the rhythm anew, possibly after
 * the due date of the date that is then closed. The later of the two counts as the closed date.
 *
 * @param input - The rhythm and the date that is closed.
 * @returns The first date after both that date and the closing, and those passed over.
 */
function continueRhythm(input: ContinueRhythmInput): Continuation {
	const { due, interval, start } = input;
	const skipped: string[] = [];
	if (interval.unit === 'once') return { next: null, skipped };

	const closed = start > due ? start : due;
	const after = input.closedOn > closed ? input.closedOn : closed;
	let date = start;
	for (let n = 1; date <= after; n += 1) {
		if (date > closed) skipped.push(date);
		date = rhythmDate(start, interval, n);
	}
	return { next: date, skipped };
}

export type { Continuation, ContinueRhythmInput };
export { addDays, continueRhythm, countedDue, rhythmDate };
