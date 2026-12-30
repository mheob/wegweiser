import { ASSIGNEE_ROLES, PRIORITIES, TASK_EVENT_KINDS } from '@wegweiser/shared';
import { sql } from 'drizzle-orm';
import {
	type AnyPgColumn,
	bigint,
	check,
	date,
	index,
	integer,
	jsonb,
	pgTable,
	primaryKey,
	text,
	timestamp,
	unique,
	uuid,
} from 'drizzle-orm/pg-core';

import { users } from '#/db/auth-tables';
import { projects, sections } from '#/db/project-tables';
import { sqlList } from '#/db/sql-list';

// Tasks, the people on them, and what happened to them.

/** What a task event records: the entries of a task's history, and `deleted` for the project's. */
export const TASK_EVENT_RECORD_KINDS = [...TASK_EVENT_KINDS, 'deleted'] as const;

/** A task in a section, or a sub-task under its parent: exactly one of the two. */
export const tasks = pgTable(
	'tasks',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		// No cascade: a section's tasks move before it is deleted.
		sectionId: uuid('section_id').references(() => sections.id),
		parentId: uuid('parent_id').references((): AnyPgColumn => tasks.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		// The plain text of before; emptied by the first write. To be dropped in a later release.
		description: text('description').notNull().default(''),
		// A `RichText`: only requests that its schema checked are written.
		descriptionDoc: jsonb('description_doc'),
		due: date('due', { mode: 'string' }),
		priority: text('priority', { enum: PRIORITIES }).notNull().default('none'),
		// From 0 within the section, or within the parent. Not unique, as for sections.
		position: integer('position').notNull(),
		createdBy: uuid('created_by')
			.notNull()
			.references(() => users.id),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		completedAt: timestamp('completed_at', { withTimezone: true }),
		completedBy: uuid('completed_by').references(() => users.id),
	},
	(table) => [
		index('tasks_project_id_idx').on(table.projectId),
		index('tasks_section_id_idx').on(table.sectionId),
		index('tasks_parent_id_idx').on(table.parentId),
		check('tasks_place_check', sql`num_nonnulls(${table.sectionId}, ${table.parentId}) = 1`),
		check('tasks_priority_check', sql`${table.priority} in (${sqlList(PRIORITIES)})`),
	],
);

/** Who is responsible for a task: a person or a role. */
export const taskAssignees = pgTable(
	'task_assignees',
	{
		taskId: uuid('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		userId: uuid('user_id').references(() => users.id),
		role: text('role', { enum: ASSIGNEE_ROLES }),
	},
	(table) => [
		// Null values are distinct, so each constraint covers only its kind of assignee.
		unique('task_assignees_user_unique').on(table.taskId, table.userId),
		unique('task_assignees_role_unique').on(table.taskId, table.role),
		index('task_assignees_user_id_idx').on(table.userId),
		check('task_assignees_holder_check', sql`num_nonnulls(${table.userId}, ${table.role}) = 1`),
		check('task_assignees_role_check', sql`${table.role} in (${sqlList(ASSIGNEE_ROLES)})`),
	],
);

/** The people involved in a task. */
export const taskParticipants = pgTable(
	'task_participants',
	{
		taskId: uuid('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id),
	},
	(table) => [primaryKey({ columns: [table.taskId, table.userId] })],
);

/** What happened to the tasks of a project. */
export const taskEvents = pgTable(
	'task_events',
	{
		// In the order the events were written.
		id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		// No foreign key: the events of a deleted task stay.
		taskId: uuid('task_id').notNull(),
		actorId: uuid('actor_id')
			.notNull()
			.references(() => users.id),
		kind: text('kind', { enum: TASK_EVENT_RECORD_KINDS }).notNull(),
		data: jsonb('data').notNull().default({}),
		occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index('task_events_task_id_idx').on(table.taskId, table.id),
		index('task_events_project_id_idx').on(table.projectId, table.id),
		check('task_events_kind_check', sql`${table.kind} in (${sqlList(TASK_EVENT_RECORD_KINDS)})`),
	],
);
