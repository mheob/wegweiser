// The calendar weeks of a weekly entry. A week runs Monday to Sunday and is named by its Monday, a
// `yyyy-MM-dd` string, computed in UTC like the rhythm.

import type { MaintenanceInterval } from '#/maintenance';
import { addDays, rhythmDate } from '#/maintenance-rhythm';
import type { WeekMark, WeekPeriod } from '#/maintenance-weekly';

const DAYS_PER_WEEK = 7;
const MS_PER_DAY = 86_400_000;
/** The day of the next month from which an unconfirmed week is missing. */
const MISSING_DAY = '10';

type WeekStatus = 'confirmed' | 'dropped' | 'missing' | 'pending' | 'ahead' | 'inactive';

/** A `WeeklyLog` that is only read. */
interface ReadLog {
	readonly marks: readonly Readonly<WeekMark>[];
	readonly periods: readonly Readonly<WeekPeriod>[];
}

interface YearSummary {
	confirmed: number;
	/** The confirmed and the missing weeks. */
	total: number;
	missing: string[];
}

/**
 * @param interval - How often.
 * @returns Whether it is every week, which has calendar weeks instead of single dates.
 */
function isWeekly(interval: MaintenanceInterval): boolean {
	return interval.unit === 'week' && interval.count === 1;
}

/**
 * @param day - A day.
 * @returns The Monday of its week.
 */
function weekStartOf(day: string): string {
	// Sunday is 0 for `Date` and the last day here.
	return addDays(day, -((new Date(day).getUTCDay() + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK));
}

/**
 * @param week - The Monday of a week.
 * @returns Its ISO calendar week, and the year that week belongs to.
 */
function isoWeekOf(week: string): { year: number; week: number } {
	// The year of its fourth day is the year of the week.
	const middle = addDays(weekStartOf(week), 3);
	const year = middle.slice(0, 'yyyy'.length);
	const days = (Date.parse(middle) - Date.parse(`${year}-01-01`)) / MS_PER_DAY;
	return { week: Math.floor(days / DAYS_PER_WEEK) + 1, year: Number(year) };
}

/**
 * @param year - A year.
 * @returns The Mondays of its 52 or 53 calendar weeks.
 */
function weeksOfYear(year: number): string[] {
	const weeks: string[] = [];
	// 4 January is always in the first week.
	let week = weekStartOf(`${year}-01-04`);
	while (isoWeekOf(week).year === year) {
		weeks.push(week);
		week = addDays(week, DAYS_PER_WEEK);
	}
	return weeks;
}

/**
 * @param week - The Monday of a week.
 * @returns The day from which it is missing while unconfirmed: the 10th after the month of its
 *   Sunday.
 */
function missingFrom(week: string): string {
	const month = addDays(week, DAYS_PER_WEEK - 1).slice(0, 'yyyy-MM'.length);
	const next = rhythmDate(`${month}-01`, { count: 1, unit: 'month' }, 1);
	return `${next.slice(0, 'yyyy-MM'.length)}-${MISSING_DAY}`;
}

/**
 * @param week - The Monday of a week.
 * @param log - The periods and the marks of an entry.
 * @param today - The day in Berlin.
 * @returns How the week stands. A mark counts also outside the periods.
 */
function weekStatus(week: string, log: ReadLog, today: string): WeekStatus {
	const mark = log.marks.find((candidate) => candidate.week === week);
	if (mark) return mark.state;
	const checked = log.periods.some(({ from, to }) => week >= from && (to === null || week <= to));
	if (!checked) return 'inactive';
	if (week > weekStartOf(today)) return 'ahead';
	return today >= missingFrom(week) ? 'missing' : 'pending';
}

/**
 * @param log - The periods and the marks of an entry.
 * @param today - The day in Berlin.
 * @returns The Mondays of all missing weeks, oldest first.
 */
function missingWeeks(log: ReadLog, today: string): string[] {
	const weeks: string[] = [];
	const running = weekStartOf(today);
	for (const { from, to } of log.periods) {
		const last = to === null || to > running ? running : to;
		for (let week = from; week <= last; week = addDays(week, DAYS_PER_WEEK)) {
			if (weekStatus(week, log, today) === 'missing') weeks.push(week);
		}
	}
	// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
	return weeks.sort((a, b) => a.localeCompare(b));
}

/**
 * @param log - The periods and the marks of an entry.
 * @param year - A year of calendar weeks.
 * @param today - The day in Berlin.
 * @returns How many of its weeks are confirmed, and which are missing.
 */
function yearSummary(log: ReadLog, year: number, today: string): YearSummary {
	let confirmed = 0;
	const missing: string[] = [];
	for (const week of weeksOfYear(year)) {
		const status = weekStatus(week, log, today);
		if (status === 'confirmed') confirmed += 1;
		if (status === 'missing') missing.push(week);
	}
	return { confirmed, missing, total: confirmed + missing.length };
}

export type { WeekStatus, YearSummary };
export {
	isoWeekOf,
	isWeekly,
	missingFrom,
	missingWeeks,
	weeksOfYear,
	weekStartOf,
	weekStatus,
	yearSummary,
};
