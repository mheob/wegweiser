/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
// The lists of the overview: what needs someone, what is ahead, and all by place.
import {
	addDays,
	type AttentionPoint,
	attentionOf,
	type ListedMaintenance,
	type MaintenanceDate,
	type MaintenanceKind,
	type MaintenancePerformer,
	missingFrom,
	missingWeeks,
	type Moment,
	isoWeekOf,
	type YearSummary,
	yearSummary,
} from '@wegweiser/shared';

/** How far the list of what is ahead reaches. */
const AHEAD_DAYS = 90;
const GERMAN = new Intl.Collator('de');

/** The filters of the overview; an empty one takes everything. */
interface MaintenanceFilter {
	readonly kind: MaintenanceKind | '';
	readonly performer: MaintenancePerformer | '';
	/** Whether ended entries stand in the list by place. */
	readonly ended: boolean;
}

/** One reason why a date needs someone. */
interface DateToDo {
	readonly entry: ListedMaintenance;
	readonly date: MaintenanceDate;
	readonly point: AttentionPoint;
}

/** The missing weeks of a weekly entry. */
interface WeeksToDo {
	readonly entry: ListedMaintenance;
	/** Their Mondays, oldest first. */
	readonly weeks: readonly string[];
}

type ToDoLine = DateToDo | WeeksToDo;

/** How a weekly entry stands in the running year. */
interface WeeklyLine {
	readonly entry: ListedMaintenance;
	readonly summary: YearSummary;
}

/** An open date in the coming days. */
interface AheadLine {
	readonly entry: ListedMaintenance;
	readonly date: MaintenanceDate;
	/** The appointment while it is still to come, else null. */
	readonly appointment: Moment | null;
	/** The day of that appointment, else the due date. */
	readonly on: string;
}

interface PlaceRow {
	readonly entry: ListedMaintenance;
	/** The open date, if there is one. */
	readonly next: MaintenanceDate | null;
	/** The date that was done last, if one was. */
	readonly last: MaintenanceDate | null;
}

interface MaintenanceGroups {
	readonly toDo: readonly ToDoLine[];
	readonly ahead: readonly AheadLine[];
	readonly weekly: readonly WeeklyLine[];
	readonly byPlace: readonly { readonly place: string; readonly rows: readonly PlaceRow[] }[];
	/** How many entries the lists show. */
	readonly count: number;
}

function byName(a: ListedMaintenance, b: ListedMaintenance): number {
	return GERMAN.compare(a.name, b.name);
}

function openDate(entry: ListedMaintenance): MaintenanceDate | null {
	return entry.dates.find(({ state }) => state === 'open') ?? null;
}

function lastDone(entry: ListedMaintenance): MaintenanceDate | null {
	const done = entry.dates.filter(({ state }) => state === 'done');
	// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
	done.sort((a, b) => (b.doneOn ?? '').localeCompare(a.doneOn ?? ''));
	return done[0] ?? null;
}

/**
 * @param line - A line of the things to do.
 * @returns The day it has to happen by; for missing weeks the day the oldest became missing.
 */
function dayOf(line: ToDoLine): string {
	if ('point' in line) return line.point.on;
	const [oldest = ''] = line.weeks;
	return missingFrom(oldest);
}

function toDoOf(entries: readonly ListedMaintenance[], today: string): ToDoLine[] {
	const lines = entries.flatMap((entry): ToDoLine[] => {
		const dated = attentionOf(entry, entry.dates, today).flatMap((point) => {
			const date = entry.dates.find(({ id }) => id === point.dateId);
			return date === undefined ? [] : [{ date, entry, point }];
		});
		const weeks = entry.weekly === null ? [] : missingWeeks(entry.weekly, today);
		return weeks.length === 0 ? dated : [...dated, { entry, weeks }];
	});
	// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
	return lines.sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || byName(a.entry, b.entry));
}

/**
 * @param entries - The listed entries.
 * @param today - The day in Berlin.
 * @returns The weekly ones by name, with the weeks of the running year.
 */
function weeklyOf(entries: readonly ListedMaintenance[], today: string): WeeklyLine[] {
	const { year } = isoWeekOf(today);
	const lines = entries.flatMap((entry) =>
		entry.weekly === null ? [] : [{ entry, summary: yearSummary(entry.weekly, year, today) }],
	);
	// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
	return lines.sort((a, b) => byName(a.entry, b.entry));
}

/**
 * An appointment counts before the due date only while it is still to come. Either day puts a date
 * in the window.
 *
 * @param entries - The chosen entries.
 * @param today - The day in Berlin.
 * @returns The open dates of the coming days, the nearest first.
 */
function aheadOf(entries: readonly ListedMaintenance[], today: string): AheadLine[] {
	const until = addDays(today, AHEAD_DAYS);
	const inWindow = (day: string): boolean => day >= today && day <= until;
	const lines = entries.flatMap((entry) => {
		const date = entry.endedAt === null ? openDate(entry) : null;
		if (date === null) return [];
		const booked = date.appointment;
		const appointment = booked !== null && booked.date >= today ? booked : null;
		const on = appointment?.date ?? date.due;
		return inWindow(on) || inWindow(date.due) ? [{ appointment, date, entry, on }] : [];
	});
	// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
	return lines.sort((a, b) => a.on.localeCompare(b.on) || byName(a.entry, b.entry));
}

function placesOf(entries: readonly ListedMaintenance[]): MaintenanceGroups['byPlace'] {
	const places = [...new Set(entries.map(({ place }) => place))];
	// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
	places.sort((a, b) => GERMAN.compare(a, b));
	return places.map((place) => {
		const here = entries.filter((entry) => entry.place === place);
		// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
		here.sort(byName);
		const rows = here.map((entry) => ({ entry, last: lastDone(entry), next: openDate(entry) }));
		return { place, rows };
	});
}

/**
 * @param entries - All entries.
 * @param filter - The filters of the page. Ended entries that still miss a report are asked for
 *   without the switch too: else nobody would see that of a single date.
 * @param today - The day in Berlin.
 * @returns The lists of the overview.
 */
function groupMaintenance(
	entries: readonly ListedMaintenance[],
	filter: MaintenanceFilter,
	today: string,
): MaintenanceGroups {
	const { ended, kind, performer } = filter;
	const chosen = entries.filter(
		(entry) =>
			(kind === '' || entry.kind === kind) && (performer === '' || entry.performer === performer),
	);
	const listed = chosen.filter((entry) => ended || entry.endedAt === null);
	const toDo = toDoOf(chosen, today);
	const shown = new Set([...listed, ...toDo.map(({ entry }) => entry)].map(({ id }) => id));
	return {
		ahead: aheadOf(chosen, today),
		byPlace: placesOf(listed),
		count: shown.size,
		toDo,
		weekly: weeklyOf(listed, today),
	};
}

export type { AheadLine, MaintenanceFilter, MaintenanceGroups, PlaceRow, ToDoLine, WeeklyLine };
export { groupMaintenance };
