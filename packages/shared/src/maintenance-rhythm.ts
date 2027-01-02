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
	/** The due date of the date that is closed, as it was before any move. */
	readonly due: string;
	/** The day it was done or dropped. */
	readonly closedOn: string;
}

/**
 * @param input - The rhythm and the date that is closed.
 * @returns The first date after both the due date and the closing, and those passed over.
 */
function continueRhythm(input: ContinueRhythmInput): Continuation {
	const { due, interval, start } = input;
	const skipped: string[] = [];
	if (interval.unit === 'once') return { next: null, skipped };

	const after = input.closedOn > due ? input.closedOn : due;
	let date = start;
	for (let n = 1; date <= after; n += 1) {
		if (date > due) skipped.push(date);
		date = rhythmDate(start, interval, n);
	}
	return { next: date, skipped };
}

export type { Continuation, ContinueRhythmInput };
export { addDays, continueRhythm, rhythmDate };
