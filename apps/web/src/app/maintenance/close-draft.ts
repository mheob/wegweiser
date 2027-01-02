/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
// What is typed about one execution: recording, dropping, adding an earlier one and correcting.
import {
	addYears,
	type Continuation,
	continueRhythm,
	countedDue,
	doneMaintenanceSchema,
	type DoneMaintenanceRequest,
	dropMaintenanceSchema,
	type DropMaintenanceRequest,
	type ExecutionResult,
	MAINTENANCE_RETENTION_YEARS,
	type MaintenanceDate,
	type MaintenanceEntry,
	MAX_DROP_REASON,
	MAX_EXECUTION_NOTE,
	MAX_PARTICIPANTS,
	type MessageKey,
	type MessageParams,
	pastMaintenanceSchema,
	type PastMaintenanceRequest,
	recordMaintenanceSchema,
	type RecordMaintenanceRequest,
} from '@wegweiser/shared';

/** What the dialog of an execution is opened for. */
type CloseMode = 'correct' | 'done' | 'drop' | 'past';

interface CloseDraft {
	readonly doneOn: string;
	/** The due date of an earlier execution; empty for the day it was done. */
	readonly due: string;
	readonly result: ExecutionResult | '';
	readonly note: string;
	readonly participants: string;
	readonly reportSeen: boolean;
	/** The next date as the person entered it; null follows the suggestion. */
	readonly next: string | null;
	readonly reason: string;
}

type CloseField = 'doneOn' | 'due' | 'next' | 'note' | 'participants' | 'reason' | 'result';

interface CloseProblem {
	readonly key: MessageKey;
	readonly params?: MessageParams;
}

/** What to send, without the revision. */
type CloseBody =
	| { readonly mode: 'correct'; readonly input: Omit<RecordMaintenanceRequest, 'revision'> }
	| { readonly mode: 'done'; readonly input: Omit<DoneMaintenanceRequest, 'revision'> }
	| { readonly mode: 'drop'; readonly input: Omit<DropMaintenanceRequest, 'revision'> }
	| { readonly mode: 'past'; readonly input: Omit<PastMaintenanceRequest, 'revision'> };

interface CloseContext {
	readonly entry: Pick<MaintenanceEntry, 'interval' | 'rhythmStart'>;
	/** The date that is closed or corrected; null for an earlier execution. */
	readonly date: MaintenanceDate | null;
	/** The day in Berlin. */
	readonly today: string;
}

const FIRST_DAY = '2000-01-01';
const FIELDS: readonly CloseField[] = [
	'doneOn',
	'due',
	'next',
	'note',
	'participants',
	'reason',
	'result',
];

const isDay = (day: string): boolean => /^\d{4}-\d{2}-\d{2}$/u.test(day);

/**
 * @param day - What was entered.
 * @param today - The day in Berlin.
 * @returns Whether something can have been done on that day.
 */
const isPastDay = (day: string, today: string): boolean =>
	isDay(day) && day >= FIRST_DAY && day <= today;

/**
 * @param mode - What the dialog is for.
 * @param date - The date it is about; null for an earlier execution.
 * @param today - The day in Berlin.
 * @returns The form as it opens: a correction starts from the record, a closing with today.
 */
function closeDraftOf(mode: CloseMode, date: MaintenanceDate | null, today: string): CloseDraft {
	const record = mode === 'correct' ? date : null;
	return {
		doneOn: record?.doneOn ?? (mode === 'past' ? '' : today),
		due: '',
		next: null,
		note: record?.note ?? '',
		participants: record?.participants ?? '',
		reason: '',
		reportSeen: (record?.reportSeenAt ?? null) !== null,
		result: record?.result ?? '',
	};
}

/**
 * @param context - The entry and the day in Berlin.
 * @param context.entry - The entry.
 * @param context.today - The day in Berlin.
 * @param date - The open date.
 * @param closedOn - The chosen day.
 * @returns The next date and those that count as not done, as the API works them out; null while
 *   the day cannot be saved.
 */
function continuationOf(
	{ entry, today }: Pick<CloseContext, 'entry' | 'today'>,
	date: Pick<MaintenanceDate, 'due' | 'originalDue'>,
	closedOn: string,
): Continuation | null {
	if (!isPastDay(closedOn, today)) return null;
	return continueRhythm({
		closedOn,
		due: countedDue(entry.rhythmStart, date),
		interval: entry.interval,
		start: entry.rhythmStart,
	});
}

/**
 * @param day - The day of an execution.
 * @param today - The day in Berlin.
 * @returns Whether its files and participants are past their period, and go the coming night.
 */
function isExpiredExecution(day: string, today: string): boolean {
	if (!isDay(day)) return false;
	const limit = addYears(new Date(today), -MAINTENANCE_RETENTION_YEARS);
	return day < limit.toISOString().slice(0, 'yyyy-MM-dd'.length);
}

const PROBLEMS: Readonly<Record<CloseField, CloseProblem>> = {
	doneOn: { key: 'maintenance.dialog.dayError' },
	due: { key: 'maintenance.dialog.dateError' },
	next: { key: 'maintenance.dialog.dateError' },
	note: { key: 'maintenance.dialog.textError', params: { max: MAX_EXECUTION_NOTE } },
	participants: { key: 'maintenance.dialog.textError', params: { max: MAX_PARTICIPANTS } },
	reason: { key: 'maintenance.dialog.reasonError', params: { max: MAX_DROP_REASON } },
	result: { key: 'maintenance.dialog.resultError' },
};

const SCHEMAS = {
	correct: recordMaintenanceSchema,
	done: doneMaintenanceSchema,
	drop: dropMaintenanceSchema,
	past: pastMaintenanceSchema,
} as const;

/**
 * @param mode - What the dialog is for.
 * @param draft - The form.
 * @param next - The next date as shown.
 * @returns What the schema of the route checks; the revision is a placeholder.
 */
function valuesOf(mode: CloseMode, draft: CloseDraft, next: string | null): object {
	const { doneOn, due, note, participants, reason, reportSeen, result } = draft;
	const execution = { doneOn, note, participants, reportSeen, result };
	if (mode === 'drop') return { next, reason, revision: 1 };
	if (mode === 'done') return { ...execution, next, revision: 1 };
	if (mode === 'past' && due !== '') return { ...execution, due, revision: 1 };
	return { ...execution, revision: 1 };
}

/**
 * @param next - The next date as shown.
 * @param closedOn - The day of the closing.
 * @param context - The entry and its open date.
 * @returns What the API refuses although the date is one: it must come after the closing and after
 *   the due date of the closed one.
 */
function nextProblem(next: string, closedOn: string, context: CloseContext): CloseProblem | null {
	const { date, entry, today } = context;
	if (date === null || !isPastDay(closedOn, today)) return null;
	const due = countedDue(entry.rhythmStart, date);
	const after = closedOn > due ? closedOn : due;
	if (next > after) return null;
	// The dialog writes the day as people read it.
	return { key: 'maintenance.dialog.nextError', params: { date: after } };
}

/**
 * @param mode - What the dialog is for.
 * @param draft - The form.
 * @param context - What it is about.
 * @returns The next date to send and to show: null where there is none.
 */
function nextOf(mode: CloseMode, draft: CloseDraft, context: CloseContext): string | null {
	const { date, entry, today } = context;
	if ((mode !== 'done' && mode !== 'drop') || date === null) return null;
	if (entry.interval.unit === 'once') return null;
	const closedOn = mode === 'drop' ? today : draft.doneOn;
	return draft.next ?? continuationOf(context, date, closedOn)?.next ?? '';
}

/**
 * @param issues - What the schema found.
 * @returns The problem of each field.
 */
function problemsOf(
	issues: readonly { readonly path: readonly PropertyKey[] }[],
): Map<CloseField, CloseProblem> {
	const problems = new Map<CloseField, CloseProblem>();
	for (const { path } of issues) {
		const field = FIELDS.find((name) => name === path[0]);
		if (field !== undefined) problems.set(field, PROBLEMS[field]);
	}
	return problems;
}

/**
 * Adds what only the clock and the entry say about the days.
 *
 * @param problems - The problems so far; these are added to them.
 * @param form - What was entered, and around it.
 * @param form.context - The entry and the day in Berlin.
 * @param form.draft - The values.
 * @param form.mode - What the form does.
 * @param form.next - The next date that would be sent.
 */
function addDayProblems(
	problems: Map<CloseField, CloseProblem>,
	{
		context,
		draft,
		mode,
		next,
	}: {
		readonly context: CloseContext;
		readonly draft: CloseDraft;
		readonly mode: CloseMode;
		readonly next: string | null;
	},
): void {
	if (mode !== 'drop' && !isPastDay(draft.doneOn, context.today)) {
		problems.set('doneOn', PROBLEMS.doneOn);
	}
	if (next === null || problems.has('next')) return;
	const closedOn = mode === 'drop' ? context.today : draft.doneOn;
	const problem = nextProblem(next, closedOn, context);
	if (problem !== null) problems.set('next', problem);
}

/**
 * Checks the form against the schema of the route, and against what only the day and the entry say.
 *
 * @param mode - What the dialog is for.
 * @param draft - The form.
 * @param context - What it is about.
 * @returns What to send, or the problem of each field.
 */
function checkClose(
	mode: CloseMode,
	draft: CloseDraft,
	context: CloseContext,
): { body: CloseBody | null; problems: ReadonlyMap<CloseField, CloseProblem> } {
	const next = nextOf(mode, draft, context);
	const parsed = SCHEMAS[mode].safeParse(valuesOf(mode, draft, next));
	const problems = problemsOf(parsed.success ? [] : parsed.error.issues);
	addDayProblems(problems, { context, draft, mode, next });
	if (!parsed.success || problems.size > 0) return { body: null, problems };
	const { revision: _, ...input } = parsed.data;
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the schema of the mode parsed it
	return { body: { input, mode } as CloseBody, problems };
}

export type { CloseBody, CloseDraft, CloseField, CloseMode, CloseProblem };
export { checkClose, closeDraftOf, continuationOf, isExpiredExecution };
