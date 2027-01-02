// The weeks of a weekly entry and their confirmations as they are answered. Apart from `#/maintenance-weekly`, which needs
// `#/maintenance`, and which answers entries with their weeks.
// zod/mini with named imports, as in `#/api`.
import {
	array,
	enum as zodEnum,
	iso,
	nullable,
	object,
	string,
	uuid,
	type infer as Infer,
} from 'zod/mini';

import { attachmentSchema } from '#/attachments';
import { EXECUTION_RESULTS } from '#/maintenance-results';
import { personRefSchema } from '#/person-ref';

const MARK_STATES = ['confirmed', 'dropped'] as const;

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

export type { MaintenanceConfirmation, WeeklyLog, WeekMark, WeekPeriod };
export { maintenanceConfirmationSchema, MARK_STATES, weeklyLogSchema };
