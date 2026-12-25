import { DEFAULT_NOTIFICATION_MODE, NOTIFICATION_MODES } from '@wegweiser/shared';
import { sql } from 'drizzle-orm';
import {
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
import { sqlList } from '#/db/sql-list';
import type { NotificationKind } from '#/notifications/notification-kinds';

// Notifications are an outbox: the change that causes one writes it in its own transaction, and the
// mail goes out after the commit, in the daily digest or in a retry.

/** The ways a notification reaches a person. */
export const NOTIFICATION_CHANNELS = ['email'] as const;
export const DELIVERY_STATUSES = ['pending', 'sent', 'skipped', 'failed'] as const;
/** The category of a setting that covers every kind; later stages may add narrower ones. */
export const ANY_CATEGORY = '*';

/** What people chose. Without a row, `DEFAULT_NOTIFICATION_MODE` applies. */
export const notificationSettings = pgTable(
	'notification_settings',
	{
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		channel: text('channel', { enum: NOTIFICATION_CHANNELS }).notNull(),
		category: text('category').notNull().default(ANY_CATEGORY),
		mode: text('mode', { enum: NOTIFICATION_MODES }).notNull().default(DEFAULT_NOTIFICATION_MODE),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		primaryKey({ columns: [table.userId, table.channel, table.category] }),
		check(
			'notification_settings_channel_check',
			sql`${table.channel} in (${sqlList(NOTIFICATION_CHANNELS)})`,
		),
		check(
			'notification_settings_mode_check',
			sql`${table.mode} in (${sqlList(NOTIFICATION_MODES)})`,
		),
	],
);

/** One change, for one person. */
export const notifications = pgTable(
	'notifications',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		recipientId: uuid('recipient_id')
			.notNull()
			.references(() => users.id),
		// Null when the app itself acted.
		actorId: uuid('actor_id').references(() => users.id),
		// `notify` writes only known kinds.
		kind: text('kind').$type<NotificationKind>().notNull(),
		subjectType: text('subject_type').notNull(),
		subjectId: text('subject_id').notNull(),
		data: jsonb('data').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		// Not sent before this time.
		dueAt: timestamp('due_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [index('notifications_recipient_id_idx').on(table.recipientId)],
);

/** The state of a notification on one channel. */
export const notificationDeliveries = pgTable(
	'notification_deliveries',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		notificationId: uuid('notification_id')
			.notNull()
			.references(() => notifications.id, { onDelete: 'cascade' }),
		channel: text('channel', { enum: NOTIFICATION_CHANNELS }).notNull(),
		status: text('status', { enum: DELIVERY_STATUSES }).notNull().default('pending'),
		attempts: integer('attempts').notNull().default(0),
		lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
		sentAt: timestamp('sent_at', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		unique('notification_deliveries_channel_unique').on(table.notificationId, table.channel),
		index('notification_deliveries_status_idx').on(table.status, table.channel),
		check(
			'notification_deliveries_channel_check',
			sql`${table.channel} in (${sqlList(NOTIFICATION_CHANNELS)})`,
		),
		check(
			'notification_deliveries_status_check',
			sql`${table.status} in (${sqlList(DELIVERY_STATUSES)})`,
		),
	],
);

/** The digests that went out, one per person and day: the claim that keeps a doubled run from sending twice. */
export const notificationDigests = pgTable(
	'notification_digests',
	{
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		// The day in Berlin.
		localDate: date('local_date', { mode: 'string' }).notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [primaryKey({ columns: [table.userId, table.localDate] })],
);
