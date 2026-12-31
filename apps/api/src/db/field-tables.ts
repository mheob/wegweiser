import { FIELD_TYPES, MAX_DECIMALS } from '@wegweiser/shared';
import { sql } from 'drizzle-orm';
import {
	bigint,
	check,
	date,
	foreignKey,
	index,
	integer,
	numeric,
	pgTable,
	primaryKey,
	text,
	unique,
	uuid,
} from 'drizzle-orm/pg-core';

import { users } from '#/db/auth-tables';
import { projects } from '#/db/project-tables';
import { serviceProviders } from '#/db/provider-tables';
import { sqlList } from '#/db/sql-list';
import { tasks } from '#/db/task-tables';

// The fields a project adds to its tasks, and their values.

// As many digits as `decimalSchema` takes: 12 before and `MAX_DECIMALS` after the point.
const NUMBER_DIGITS = { precision: 18, scale: MAX_DECIMALS };

export const customFields = pgTable(
	'custom_fields',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		// Not unique in the database: `sameName` decides, under the lock of the project.
		name: text('name').notNull(),
		type: text('type', { enum: FIELD_TYPES }).notNull(),
		// From 0 within the project. Not unique, as for sections.
		position: integer('position').notNull(),
	},
	(table) => [
		index('custom_fields_project_id_idx').on(table.projectId),
		check('custom_fields_type_check', sql`${table.type} in (${sqlList(FIELD_TYPES)})`),
	],
);

/** What a field of the type `choice` can be set to. */
export const customFieldOptions = pgTable(
	'custom_field_options',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		fieldId: uuid('field_id')
			.notNull()
			.references(() => customFields.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		// From 0 within the field.
		position: integer('position').notNull(),
	},
	// The target of the values' foreign key: an option counts only for its own field.
	(table) => [unique('custom_field_options_field_id_id_unique').on(table.fieldId, table.id)],
);

/** The value of a field on a task, in the column of the field's type. An empty value has no row. */
export const customFieldValues = pgTable(
	'custom_field_values',
	{
		taskId: uuid('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		fieldId: uuid('field_id')
			.notNull()
			.references(() => customFields.id, { onDelete: 'cascade' }),
		text: text('text'),
		// Read as text with all six decimals: `12.500000`.
		number: numeric('number', NUMBER_DIGITS),
		// Within `MAX_CENTS`, so a number holds it exactly.
		cents: bigint('cents', { mode: 'number' }),
		date: date('date', { mode: 'string' }),
		optionId: uuid('option_id'),
		// No cascade for people and providers: whoever a task names stays.
		userId: uuid('user_id').references(() => users.id),
		providerId: uuid('provider_id').references(() => serviceProviders.id),
	},
	(table) => [
		primaryKey({ columns: [table.taskId, table.fieldId] }),
		foreignKey({
			columns: [table.fieldId, table.optionId],
			foreignColumns: [customFieldOptions.fieldId, customFieldOptions.id],
			name: 'custom_field_values_option_fk',
		}).onDelete('cascade'),
		index('custom_field_values_field_id_option_id_idx').on(table.fieldId, table.optionId),
		index('custom_field_values_provider_id_idx').on(table.providerId),
		check(
			'custom_field_values_value_check',
			sql`num_nonnulls(${table.text}, ${table.number}, ${table.cents}, ${table.date}, ${table.optionId}, ${table.userId}, ${table.providerId}) = 1`,
		),
	],
);
