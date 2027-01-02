// The weeks of a weekly entry as they are answered. Apart from `#/maintenance-weekly`, which needs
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

import { EXECUTION_RESULTS } from '#/maintenance-results';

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

export type { WeeklyLog, WeekMark, WeekPeriod };
export { MARK_STATES, weeklyLogSchema };
