import { AUDIT_ACTIONS } from '@wegweiser/shared';
import { sql } from 'drizzle-orm';
import {
	type AnyPgColumn,
	bigint,
	check,
	index,
	jsonb,
	pgTable,
	text,
	timestamp,
	uuid,
} from 'drizzle-orm/pg-core';

import { users } from '#/db/auth-tables';

/**
 * The audit history. Append-only: the migration after the one that creates it calls
 * `wegweiser_make_append_only`. Only `db/audit.ts` reads and writes it.
 */
export const auditEntries = pgTable(
	'audit_entries',
	{
		// In the order the entries were written.
		id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
		occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
		// Null when the app itself acted.
		actorId: uuid('actor_id').references(() => users.id),
		// Not checked in the database: old entries keep the actions of their time.
		action: text('action', { enum: AUDIT_ACTIONS }).notNull(),
		subjectType: text('subject_type').notNull(),
		subjectId: text('subject_id').notNull(),
		// Refers to the projects of stage 2.
		projectId: uuid('project_id'),
		data: jsonb('data').notNull().default({}),
		reason: text('reason'),
		correctsId: bigint('corrects_id', { mode: 'bigint' }).references(
			(): AnyPgColumn => auditEntries.id,
		),
	},
	(table) => [
		check(
			'audit_entries_correction_check',
			sql`${table.correctsId} is null or ${table.reason} is not null`,
		),
		index('audit_entries_subject_idx').on(table.subjectType, table.subjectId, table.id.desc()),
	],
);
