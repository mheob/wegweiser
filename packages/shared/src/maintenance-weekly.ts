// What is sent and answered about the calendar weeks of a weekly entry.
// zod/mini with named imports, as in `#/api`.
import {
	array,
	enum as zodEnum,
	maxLength,
	minLength,
	refine,
	strictObject,
	type infer as Infer,
} from 'zod/mini';

import {
	dropReasonSchema,
	FIRST_DAY,
	LAST_DAY,
	executionNoteSchema,
	EXECUTION_RESULTS,
	revisionSchema,
} from '#/maintenance';
import { weekStartOf } from '#/maintenance-weeks';
import { areDistinct, chosenDateSchema } from '#/schema-parts';

/** Two years of weeks. */
const MAX_WEEKS_AT_ONCE = 106;

// A day that does not parse has no weekday, so it never reaches `weekStartOf`, which would throw.
const isMonday = refine<string>(
	(day: string) => new Date(day).getUTCDay() === 1 && weekStartOf(day) === day,
	'a week is named by its Monday',
);
/** The Monday of the week of every day that can be entered: the first one is still in 1999. */
const withinWeeks = refine<string>(
	(day: string) => day >= weekStartOf(FIRST_DAY) && day <= LAST_DAY,
	'year out of range',
);
const weekSchema = chosenDateSchema.check(isMonday, withinWeeks);

const weekListSchema = array(weekSchema).check(
	minLength(1),
	maxLength(MAX_WEEKS_AT_ONCE),
	refine<string[]>(areDistinct, 'must not repeat'),
);

const defectHasNote = refine<{ result: string; note: string | null }>(
	({ note, result }: Readonly<{ result: string; note: string | null }>) =>
		result !== 'defect' || note !== null,
	'a defect needs a note',
);
const confirmedWeekSchema = strictObject({
	note: executionNoteSchema,
	result: zodEnum(EXECUTION_RESULTS),
	week: weekSchema,
}).check(defectHasNote);

const confirmWeeksSchema = strictObject({
	revision: revisionSchema,
	weeks: array(confirmedWeekSchema).check(
		minLength(1),
		maxLength(MAX_WEEKS_AT_ONCE),
		refine<{ week: string }[]>(
			(weeks: readonly Readonly<{ week: string }>[]) => areDistinct(weeks.map(({ week }) => week)),
			'must not repeat',
		),
	),
});
type ConfirmWeeksRequest = Infer<typeof confirmWeeksSchema>;

const dropWeeksSchema = strictObject({
	reason: dropReasonSchema,
	revision: revisionSchema,
	weeks: weekListSchema,
});
type DropWeeksRequest = Infer<typeof dropWeeksSchema>;

const resetWeeksSchema = strictObject({ revision: revisionSchema, weeks: weekListSchema });
type ResetWeeksRequest = Infer<typeof resetWeeksSchema>;

export type { ConfirmWeeksRequest, DropWeeksRequest, ResetWeeksRequest };
export { confirmWeeksSchema, dropWeeksSchema, MAX_WEEKS_AT_ONCE, resetWeeksSchema };
export {
	type MaintenanceConfirmation,
	maintenanceConfirmationSchema,
	type WeeklyLog,
	type WeekMark,
	type WeekPeriod,
	weeklyLogSchema,
} from '#/maintenance-week-log';
