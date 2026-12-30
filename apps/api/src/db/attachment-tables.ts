import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from '#/db/auth-tables';
import { tasks } from '#/db/task-tables';

/** The files of tasks and sub-tasks. The files themselves are in the storage (`FILE_STORAGE`). */
export const taskAttachments = pgTable(
	'task_attachments',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		taskId: uuid('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		uploaderId: uuid('uploader_id')
			.notNull()
			.references(() => users.id),
		// As `createAttachmentSchema` cleaned it. Never part of a path or a storage key.
		name: text('name').notNull(),
		contentType: text('content_type').notNull(),
		// In bytes.
		size: integer('size').notNull(),
		storageKey: text('storage_key').notNull().unique(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		// Null until the upload is checked: such a file is neither shown nor served.
		confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
	},
	(table) => [index('task_attachments_task_id_idx').on(table.taskId, table.createdAt)],
);
