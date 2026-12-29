import { ACCESS_LEVELS, ROLES } from '@wegweiser/shared';
import { sql } from 'drizzle-orm';
import {
	check,
	index,
	integer,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uuid,
} from 'drizzle-orm/pg-core';

import { users } from '#/db/auth-tables';
import { sqlList } from '#/db/sql-list';

// Projects, who may do what in them, and their sections.

export const projects = pgTable('projects', {
	id: uuid('id').primaryKey().defaultRandom(),
	name: text('name').notNull(),
	createdBy: uuid('created_by')
		.notNull()
		.references(() => users.id),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	// Null while the project is active.
	archivedAt: timestamp('archived_at', { withTimezone: true }),
});

/** The level of a role in a project. A role without a row has no access. */
export const projectRoleLevels = pgTable(
	'project_role_levels',
	{
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		role: text('role', { enum: ROLES }).notNull(),
		level: text('level', { enum: ACCESS_LEVELS }).notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.projectId, table.role] }),
		check('project_role_levels_role_check', sql`${table.role} in (${sqlList(ROLES)})`),
		check('project_role_levels_level_check', sql`${table.level} in (${sqlList(ACCESS_LEVELS)})`),
	],
);

/** A person's exception in a project; it only raises the level of their roles. */
export const projectPersonLevels = pgTable(
	'project_person_levels',
	{
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id),
		level: text('level', { enum: ACCESS_LEVELS }).notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.projectId, table.userId] }),
		check('project_person_levels_level_check', sql`${table.level} in (${sqlList(ACCESS_LEVELS)})`),
	],
);

export const sections = pgTable(
	'sections',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		// From 0 within the project. Not unique, so that reordering may renumber row by row.
		position: integer('position').notNull(),
	},
	(table) => [index('sections_project_id_idx').on(table.projectId)],
);
