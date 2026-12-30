import { index, jsonb, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from '#/db/auth-tables';
import { tasks } from '#/db/task-tables';

/** The comments on tasks and sub-tasks. */
export const taskComments = pgTable(
	'task_comments',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		taskId: uuid('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		authorId: uuid('author_id')
			.notNull()
			.references(() => users.id),
		// A `RichText`: only requests that its schema checked are written.
		body: jsonb('body').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		editedAt: timestamp('edited_at', { withTimezone: true }),
	},
	(table) => [index('task_comments_task_id_idx').on(table.taskId, table.createdAt)],
);
