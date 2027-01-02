// What is sent and answered about the calendar weeks of a weekly entry.
// zod/mini with named imports, as in `#/api`.
import {
	array,
	enum as zodEnum,
	iso,
	maxLength,
	minLength,
	nullable,
	object,
	refine,
	strictObject,
	string,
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

const MARK_STATES = ['confirmed', 'dropped'] as const;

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

const dateSchema = iso.date();

/** The weeks in which an entry is checked; `to` is the last one that counts. */
const weekPeriodSchema = object({ from: dateSchema, to: nullable(dateSchema) });
type WeekPeriod = Infer<typeof weekPeriodSchema>;

/** One confirmed or dropped week. */
const weekMarkSchema = object({
	confirmationId: nullable(uuid()),
	note: nullable(string()),
	reason: nullable(string()),
	result: nullable(zodEnum(EXECUTION_RESULTS)),
	state: zodEnum(MARK_STATES),
	week: dateSchema,
});
type WeekMark = Infer<typeof weekMarkSchema>;

const weeklyLogSchema = object({ marks: array(weekMarkSchema), periods: array(weekPeriodSchema) });
type WeeklyLog = Infer<typeof weeklyLogSchema>;

/** The weeks confirmed in one step, which share their files. */
const maintenanceConfirmationSchema = object({
	createdAt: iso.datetime(),
	createdBy: personRefSchema,
	files: array(attachmentSchema),
	id: uuid(),
});
type MaintenanceConfirmation = Infer<typeof maintenanceConfirmationSchema>;

export type {
	ConfirmWeeksRequest,
	DropWeeksRequest,
	MaintenanceConfirmation,
	ResetWeeksRequest,
	WeeklyLog,
	WeekMark,
	WeekPeriod,
};
export {
	confirmWeeksSchema,
	dropWeeksSchema,
	maintenanceConfirmationSchema,
	MAX_WEEKS_AT_ONCE,
	resetWeeksSchema,
	weeklyLogSchema,
};
