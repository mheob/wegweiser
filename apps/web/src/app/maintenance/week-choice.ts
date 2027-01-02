/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
// Which weeks of a weekly entry can be entered, and which taken back.
import {
	isoWeekOf,
	type ListedMaintenance,
	type WeeklyLog,
	type WeekStatus,
	weekStatus,
} from '@wegweiser/shared';

const NO_WEEKS: WeeklyLog = { marks: [], periods: [] };

/** What can be done with a week: enter it, take it back, or nothing. */
type WeekUse = 'enter' | 'takeBack';

const USES: Readonly<Record<WeekStatus, WeekUse | null>> = {
	ahead: null,
	confirmed: 'takeBack',
	dropped: 'takeBack',
	inactive: null,
	missing: 'enter',
	pending: 'enter',
};

/**
 * @param entry - An entry.
 * @returns Its weeks; none for an entry with single dates.
 */
const logOf = (entry: Pick<ListedMaintenance, 'weekly'>): WeeklyLog => entry.weekly ?? NO_WEEKS;

/**
 * @param week - The Monday of a week.
 * @param log - The weeks of its entry.
 * @param today - The day in Berlin.
 * @returns What can be done with it.
 */
const useOf = (week: string, log: WeeklyLog, today: string): WeekUse | null =>
	USES[weekStatus(week, log, today)];

/**
 * @param weeks - The Mondays of weeks.
 * @param entry - Their entry as it is now.
 * @param today - The day in Berlin.
 * @returns Those that can still be confirmed or dropped.
 */
function enterable(
	weeks: readonly string[],
	entry: Pick<ListedMaintenance, 'weekly'>,
	today: string,
): string[] {
	return weeks.filter((week) => useOf(week, logOf(entry), today) === 'enter');
}

const yearOf = (day: string): number => isoWeekOf(day).year;

/**
 * @param log - The weeks of an entry.
 * @param log.marks - The entered ones.
 * @param log.periods - When weeks count.
 * @param today - The day in Berlin.
 * @returns The years that have weeks of it, the latest first.
 */
function yearsOf({ marks, periods }: WeeklyLog, today: string): number[] {
	const years = [
		...marks.map(({ week }) => yearOf(week)),
		// An open period goes on to the running week, or begins later.
		...periods.flatMap(({ from, to }) => [
			yearOf(from),
			to === null ? Math.max(yearOf(from), yearOf(today)) : yearOf(to),
		]),
	];
	if (years.length === 0) return [];
	const last = Math.max(...years);
	return Array.from({ length: last - Math.min(...years) + 1 }, (_, back) => last - back);
}

export type { WeekUse };
export { enterable, logOf, useOf, yearsOf };
