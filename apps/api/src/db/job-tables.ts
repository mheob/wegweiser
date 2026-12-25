import { sql } from 'drizzle-orm';
import { bigint, check, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { sqlList } from '#/db/sql-list';

export const JOB_TRIGGERS = ['http', 'internal'] as const;
export const JOB_RUN_STATUSES = ['running', 'succeeded', 'failed'] as const;

/** Every run of a scheduled job. A run that stays `running` was cut off. */
export const jobRuns = pgTable(
	'job_runs',
	{
		id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
		job: text('job').notNull(),
		trigger: text('trigger', { enum: JOB_TRIGGERS }).notNull(),
		startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
		finishedAt: timestamp('finished_at', { withTimezone: true }),
		status: text('status', { enum: JOB_RUN_STATUSES }).notNull().default('running'),
		counts: jsonb('counts').$type<Readonly<Record<string, number>>>().notNull().default({}),
	},
	(table) => [
		index('job_runs_job_idx').on(table.job, table.startedAt.desc()),
		check('job_runs_trigger_check', sql`${table.trigger} in (${sqlList(JOB_TRIGGERS)})`),
		check('job_runs_status_check', sql`${table.status} in (${sqlList(JOB_RUN_STATUSES)})`),
	],
);

/** Who runs a job right now, one row per job: two runs of a job never overlap. */
export const jobLeases = pgTable('job_leases', {
	job: text('job').primaryKey(),
	holder: uuid('holder').notNull(),
	expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});
