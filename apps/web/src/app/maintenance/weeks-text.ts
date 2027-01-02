/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
// How calendar weeks read: runs of them as ranges, such as "KW 2–9, 12".
import {
	addDays,
	isoWeekOf,
	type Locale,
	type Translator,
	type YearSummary,
} from '@wegweiser/shared';

import { formatDue } from '#/tasks/due-date';

const DAYS_TO_SUNDAY = 6;

/**
 * @param numbers - Week numbers of one year, ascending.
 * @returns Them as one text; weeks in a row are a range.
 */
function rangesOf(numbers: readonly number[]): string {
	const runs: { from: number; to: number }[] = [];
	let run: { from: number; to: number } | null = null;
	for (const number of numbers) {
		if (run?.to === number - 1) run.to = number;
		else {
			run = { from: number, to: number };
			runs.push(run);
		}
	}
	return runs
		.map(({ from, to }) => (from === to ? String(from) : `${String(from)}–${String(to)}`))
		.join(', ');
}

/**
 * @param weeks - The Mondays of weeks.
 * @returns The numbers of the weeks of each year, all ascending.
 */
function byYear(weeks: readonly string[]): Map<number, number[]> {
	const years = new Map<number, number[]>();
	const sorted = [...weeks];
	// oxlint-disable-next-line unicorn/no-array-sort -- a copy; the web app targets ES2022, without `toSorted`
	sorted.sort((a, b) => a.localeCompare(b));
	for (const start of sorted) {
		const { week, year } = isoWeekOf(start);
		years.set(year, [...(years.get(year) ?? []), week]);
	}
	return years;
}

/**
 * @param weeks - The Mondays of weeks.
 * @param t - The translator.
 * @returns The weeks with their years, for a text that already says that they are weeks.
 */
function weeksList(weeks: readonly string[], t: Translator): string {
	return [...byYear(weeks)]
		.map(([year, numbers]) =>
			t('maintenance.history.week', { week: rangesOf(numbers), year: String(year) }),
		)
		.join(', ');
}

/**
 * @param weeks - The Mondays of weeks.
 * @param t - The translator.
 * @param shownYear - The year a page shows; without it, or with weeks of another one, each year is
 *   named.
 * @returns The weeks in words.
 */
function weeksText(weeks: readonly string[], t: Translator, shownYear?: number): string {
	const years = [...byYear(weeks)];
	if (years.every(([year]) => year === shownYear)) {
		return years
			.map(([, numbers]) =>
				t('maintenance.weeks.numbers', { count: numbers.length, weeks: rangesOf(numbers) }),
			)
			.join('');
	}
	return years
		.map(([year, numbers]) =>
			t('maintenance.weeks.numbersOfYear', {
				count: numbers.length,
				weeks: rangesOf(numbers),
				year: String(year),
			}),
		)
		.join(', ');
}

/**
 * @param week - The Monday of a week.
 * @param t - The translator.
 * @param locale - The language of the days.
 * @returns The week with its first and last day.
 */
function weekPeriodText(week: string, t: Translator, locale: Locale): string {
	return t('maintenance.weeks.period', {
		from: formatDue(week, locale),
		until: formatDue(addDays(week, DAYS_TO_SUNDAY), locale),
		week: weeksText([week], t, isoWeekOf(week).year),
	});
}

/**
 * @param summary - How the weeks of a year stand.
 * @param summary.confirmed - How many are confirmed.
 * @param summary.missing - The Mondays of the missing ones.
 * @param summary.total - How many count.
 * @param t - The translator.
 * @returns It in words, with the missing weeks.
 */
function summaryText({ confirmed, missing, total }: YearSummary, t: Translator): string {
	if (total === 0) return t('maintenance.weeks.summaryNone');
	const summary = t('maintenance.weeks.summary', { confirmed: String(confirmed), total });
	return missing.length === 0
		? summary
		: t('maintenance.weeks.summaryMissing', {
				count: missing.length,
				summary,
				weeks: rangesOf(missing.map((week) => isoWeekOf(week).week)),
			});
}

export { summaryText, weekPeriodText, weeksList, weeksText };
