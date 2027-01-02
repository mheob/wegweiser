/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	createMaintenanceSchema,
	isWeekly,
	MAX_ANNOUNCE_DAYS,
	MAX_INTERVAL_COUNT,
	type MaintenanceEntry,
	type MaintenanceInput,
	type MaintenanceInterval,
	type MaintenanceKind,
	type MaintenancePerformer,
	maintenanceInputSchema,
	type MessageKey,
	type MessageParams,
	type RichText,
	sameRichText,
} from '@wegweiser/shared';

/** Every week is a choice of its own: such an entry has calendar weeks and no single dates. */
type Unit = MaintenanceInterval['unit'] | 'weekly';

/** An entry as typed. */
interface MaintenanceDraft {
	readonly name: string;
	readonly place: string;
	readonly kind: MaintenanceKind;
	readonly performer: MaintenancePerformer;
	/** Empty while none is chosen. */
	readonly providerId: string;
	readonly unit: Unit;
	/** Every how many weeks, months or years; of no use for once and every week. */
	readonly count: string;
	/** The first date, or a day of the first week; only for a new entry. */
	readonly due: string;
	readonly responsibleIds: readonly string[];
	readonly reportExpected: boolean;
	/** Whether something is out of service. */
	readonly outage: boolean;
	readonly announceDays: string;
	readonly note: RichText | null;
}

/** The fields that can be refused. */
const FIELDS = ['announceDays', 'count', 'due', 'name', 'note', 'place', 'providerId'] as const;
type DraftField = (typeof FIELDS)[number];

/** A new entry: once a year by a provider, with a report; an outage is announced 7 days ahead. */
const BLANK: MaintenanceDraft = {
	announceDays: '7',
	count: '1',
	due: '',
	kind: 'maintenance',
	name: '',
	note: null,
	outage: false,
	performer: 'provider',
	place: '',
	providerId: '',
	reportExpected: true,
	responsibleIds: [],
	unit: 'year',
};

/** The text for a field that cannot be saved. */
interface FieldProblem {
	readonly key: MessageKey;
	readonly params?: MessageParams;
}

interface CheckedDraft {
	/** What to send; null with a problem. */
	readonly input: MaintenanceInput | null;
	/** The first date of a new entry, else empty. */
	readonly due: string;
	readonly problems: ReadonlyMap<DraftField, FieldProblem>;
}

/**
 * @param entry - An entry, or null for a new one.
 * @returns The form for it.
 */
function draftOf(entry: MaintenanceEntry | null): MaintenanceDraft {
	if (entry === null) return { ...BLANK };
	const { announceDays, interval, kind, name, note, performer, place, reportExpected } = entry;
	return {
		announceDays: announceDays === null ? BLANK.announceDays : String(announceDays),
		count: interval.unit === 'once' ? BLANK.count : String(interval.count),
		due: '',
		kind,
		name,
		note,
		outage: announceDays !== null,
		performer,
		place,
		providerId: entry.provider?.id ?? '',
		reportExpected,
		responsibleIds: entry.responsible.map(({ id }) => id),
		unit: isWeekly(interval) ? 'weekly' : interval.unit,
	};
}

/**
 * @param draft - The form.
 * @param kind - The chosen kind.
 * @param touched - Whether the person has set the report themselves: then it stays.
 * @returns The form with the kind, and with its preset of the report.
 */
function chooseKind(
	draft: MaintenanceDraft,
	kind: MaintenanceKind,
	touched: boolean,
): MaintenanceDraft {
	const reportExpected = touched ? draft.reportExpected : kind !== 'own_check';
	return { ...draft, kind, reportExpected };
}

/**
 * @param draft - The form.
 * @returns Its content without the note as one text; the order of the people does not count.
 */
function contentOf(draft: MaintenanceDraft): string {
	const { note: _, responsibleIds, ...fields } = draft;
	const people = [...responsibleIds];
	// oxlint-disable-next-line unicorn/no-array-sort -- a copy; the web app targets ES2022, without `toSorted`
	people.sort();
	return JSON.stringify([fields, people]);
}

/**
 * @param draft - The form now.
 * @param base - The form as it was opened.
 * @returns Whether closing it would lose something.
 */
function isChanged(draft: MaintenanceDraft, base: MaintenanceDraft): boolean {
	return contentOf(draft) !== contentOf(base) || !sameRichText(draft.note, base.note);
}

/**
 * @param text - What was typed.
 * @param min - The smallest number taken.
 * @param max - The largest one.
 * @returns The typed whole number, or null for anything else.
 */
function wholeNumber(text: string, min: number, max: number): number | null {
	const value = /^\d+$/u.test(text.trim()) ? Number(text) : Number.NaN;
	return value >= min && value <= max ? value : null;
}

/** The part of a schema issue that picks the text. */
interface Issue {
	readonly code?: string | undefined;
	readonly maximum?: unknown;
	readonly path: readonly PropertyKey[];
}

const NEEDS: Readonly<Partial<Record<DraftField, MessageKey>>> = {
	name: 'maintenance.form.nameError',
	place: 'maintenance.form.placeError',
};

/**
 * @param field - A field the schema found a problem in.
 * @param issue - The problem.
 * @returns The text for it.
 */
function problemOf(field: DraftField, issue: Issue): FieldProblem {
	if (field === 'due') return { key: 'maintenance.form.dueError' };
	if (field === 'note') return { key: 'maintenance.form.noteError' };
	if (issue.code === 'too_big') {
		return { key: 'maintenance.form.tooLong', params: { max: String(issue.maximum) } };
	}
	const needed = NEEDS[field];
	return issue.code === 'custom' || needed === undefined
		? { key: 'maintenance.form.characterError' }
		: { key: needed };
}

/**
 * @param draft - The form.
 * @param isNew - Whether it creates an entry, which can still become a weekly one.
 * @returns How often, and the problem of the number.
 */
function intervalFrom(
	draft: MaintenanceDraft,
	isNew: boolean,
): {
	interval: MaintenanceInterval;
	problem: FieldProblem | null;
} {
	const { unit } = draft;
	if (unit === 'weekly') return { interval: { count: 1, unit: 'week' }, problem: null };
	if (unit === 'once') return { interval: { unit }, problem: null };
	const count = wholeNumber(draft.count, 1, MAX_INTERVAL_COUNT);
	const weekly = unit === 'week' && count === 1;
	if (count !== null && !weekly) return { interval: { count, unit }, problem: null };
	const problem: FieldProblem = weekly
		? { key: isNew ? 'maintenance.form.weekly' : 'maintenance.form.rhythmFixed' }
		: { key: 'maintenance.form.countError', params: { max: String(MAX_INTERVAL_COUNT) } };
	return { interval: { unit: 'once' }, problem };
}

/**
 * @param draft - The form.
 * @param draft.performer - Who was chosen.
 * @param draft.providerId - The chosen provider, empty without one.
 * @returns Who carries it out as the schema checks it. A missing provider has a text of its own, so
 *   the rule of the schema must not find it too.
 */
function providerFrom({ performer, providerId }: MaintenanceDraft): {
	readonly performer: MaintenancePerformer;
	readonly providerId: string | null;
	readonly missing: boolean;
} {
	if (performer !== 'provider') return { missing: false, performer, providerId: null };
	return providerId === ''
		? { missing: true, performer: 'board', providerId: null }
		: { missing: false, performer, providerId };
}

/**
 * @param draft - The form.
 * @param draft.announceDays - The typed lead time.
 * @param draft.outage - Whether there is an outage.
 * @param draft.reportExpected - Whether a report is expected.
 * @param draft.unit - How often.
 * @returns What is expected around a date, and the problem of the lead time. A weekly entry expects
 *   no report and no outage; what was chosen for them before is hidden.
 */
function expectedFrom({ announceDays, outage, reportExpected, unit }: MaintenanceDraft): {
	readonly days: number | null;
	readonly problem: FieldProblem | null;
	readonly report: boolean;
} {
	if (unit === 'weekly') return { days: null, problem: null, report: false };
	if (!outage) return { days: null, problem: null, report: reportExpected };
	const days = wholeNumber(announceDays, 0, MAX_ANNOUNCE_DAYS);
	const params = { max: String(MAX_ANNOUNCE_DAYS) };
	return {
		days,
		problem: days === null ? { key: 'maintenance.form.announceError', params } : null,
		report: reportExpected,
	};
}

/**
 * @param draft - The form.
 * @param isNew - Whether it creates an entry.
 * @returns What the schema checks, and the problems it cannot find: what is typed as a number, and a
 *   missing provider.
 */
function fieldsFrom(
	draft: MaintenanceDraft,
	isNew: boolean,
): {
	readonly fields: Readonly<Record<string, unknown>>;
	readonly problems: Map<DraftField, FieldProblem>;
} {
	const problems = new Map<DraftField, FieldProblem>();
	const { interval, problem } = intervalFrom(draft, isNew);
	if (problem !== null) problems.set('count', problem);

	const expected = expectedFrom(draft);
	if (expected.problem !== null) problems.set('announceDays', expected.problem);

	const { performer, providerId, missing } = providerFrom(draft);
	if (missing) problems.set('providerId', { key: 'maintenance.form.providerError' });

	return {
		fields: {
			announceDays: expected.days,
			interval,
			kind: draft.kind,
			name: draft.name,
			note: draft.note,
			performer,
			place: draft.place,
			providerId,
			reportExpected: expected.report,
			responsibleIds: [...draft.responsibleIds],
		},
		problems,
	};
}

/**
 * Checks the form against the schema of the API.
 *
 * @param draft - The form.
 * @param isNew - Whether it creates an entry, which needs a first date.
 * @returns What to send, or the first problem of each field.
 */
function checkDraft(draft: MaintenanceDraft, isNew: boolean): CheckedDraft {
	const { fields, problems } = fieldsFrom(draft, isNew);
	const parsed = isNew
		? createMaintenanceSchema.safeParse({ ...fields, due: draft.due })
		: maintenanceInputSchema.safeParse(fields);
	for (const issue of parsed.success ? [] : parsed.error.issues) {
		const field = FIELDS.find((name) => name === issue.path[0]);
		if (field !== undefined && !problems.has(field)) problems.set(field, problemOf(field, issue));
	}
	const due = isNew ? draft.due : '';
	if (!parsed.success || problems.size > 0) return { due, input: null, problems };
	const { due: _, ...input } = { due, ...parsed.data };
	return { due, input, problems };
}

export type { CheckedDraft, DraftField, MaintenanceDraft };
export { checkDraft, chooseKind, draftOf, isChanged };
