// What is sent and answered about the calendar weeks of a weekly entry.
// zod/mini with named imports, as in `#/api`.
import {
	array,
	enum as zodEnum,
	iso,
	maxLength,
	minLength,
	object,
	refine,
	strictObject,
	uuid,
	type infer as Infer,
} from 'zod/mini';

import { attachmentSchema } from '#/attachments';
import {
	dropReasonSchema,
	enteredDaySchema,
	executionNoteSchema,
	EXECUTION_RESULTS,
	revisionSchema,
} from '#/maintenance';
import { weekStartOf } from '#/maintenance-weeks';
import { personRefSchema } from '#/person-ref';
import { areDistinct } from '#/schema-parts';

/** Two years of weeks. */
const MAX_WEEKS_AT_ONCE = 106;

// A day that does not parse has no weekday, so it never reaches `weekStartOf`, which would throw.
const isMonday = refine<string>(
	(day: string) => new Date(day).getUTCDay() === 1 && weekStartOf(day) === day,
	'a week is named by its Monday',
);
const weekSchema = enteredDaySchema.check(isMonday);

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

/** The weeks confirmed in one step, which share their files. */
const maintenanceConfirmationSchema = object({
	createdAt: iso.datetime(),
	createdBy: personRefSchema,
	files: array(attachmentSchema),
	id: uuid(),
});
type MaintenanceConfirmation = Infer<typeof maintenanceConfirmationSchema>;

export type { ConfirmWeeksRequest, DropWeeksRequest, MaintenanceConfirmation, ResetWeeksRequest };
export {
	confirmWeeksSchema,
	dropWeeksSchema,
	maintenanceConfirmationSchema,
	MAX_WEEKS_AT_ONCE,
	resetWeeksSchema,
};
export {
	type WeeklyLog,
	type WeekMark,
	type WeekPeriod,
	weeklyLogSchema,
} from '#/maintenance-week-log';
