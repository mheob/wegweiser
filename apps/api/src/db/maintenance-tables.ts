import {
	DATE_STATES,
	EXECUTION_RESULTS,
	MAINTENANCE_EVENT_KINDS,
	MAINTENANCE_KINDS,
	MAINTENANCE_PERFORMERS,
	type MaintenanceInterval,
	type WeekMark,
} from '@wegweiser/shared';
import { type SQL, sql } from 'drizzle-orm';
import {
	type AnyPgColumn,
	bigint,
	boolean,
	check,
	date,
	index,
	integer,
	jsonb,
	pgTable,
	primaryKey,
	text,
	time,
	timestamp,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core';

import { users } from '#/db/auth-tables';
import { serviceProviders } from '#/db/provider-tables';
import { sqlList } from '#/db/sql-list';

// The maintenance of the board: permanent entries, their due dates, and what happened to them.

const INTERVAL_UNITS = [
	'once',
	'week',
	'month',
	'year',
] as const satisfies readonly MaintenanceInterval['unit'][];

const MARK_STATES = ['confirmed', 'dropped'] as const satisfies readonly WeekMark['state'][];

/** What the board is reminded of. */
export const MAINTENANCE_REMINDER_KINDS = [
	'appointment',
	'announce',
	'overdue',
	'report',
	'weeks',
] as const;

/**
 * @param column - A column with a day.
 * @returns The condition that it is a Monday, which names a week.
 */
const isMonday = (column: AnyPgColumn): SQL => sql`extract(isodow from ${column}) = 1`;

export const maintenanceEntries = pgTable(
	'maintenance_entries',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull(),
		// The installation or place, which groups the entries.
		place: text('place').notNull(),
		kind: text('kind', { enum: MAINTENANCE_KINDS }).notNull(),
		performer: text('performer', { enum: MAINTENANCE_PERFORMERS }).notNull(),
		// No cascade: whoever an entry names stays.
		providerId: uuid('provider_id').references(() => serviceProviders.id),
		intervalUnit: text('interval_unit', { enum: INTERVAL_UNITS }).notNull(),
		intervalCount: integer('interval_count'),
		// The day the rhythm is counted from.
		rhythmStart: date('rhythm_start', { mode: 'string' }).notNull(),
		reportExpected: boolean('report_expected').notNull(),
		// Null when no outage is expected.
		announceDays: integer('announce_days'),
		// A `RichText`: only requests that its schema checked are written.
		noteDoc: jsonb('note_doc'),
		// Goes up with every change of the entry or its dates; one based on an older one is refused.
		revision: integer('revision').notNull().default(1),
		createdBy: uuid('created_by')
			.notNull()
			.references(() => users.id),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		// Null while the entry is in use. Then, and only then, it has an open date.
		endedAt: timestamp('ended_at', { withTimezone: true }),
	},
	(table) => [
		index('maintenance_entries_provider_id_idx').on(table.providerId),
		check('maintenance_entries_kind_check', sql`${table.kind} in (${sqlList(MAINTENANCE_KINDS)})`),
		check(
			'maintenance_entries_performer_check',
			sql`${table.performer} in (${sqlList(MAINTENANCE_PERFORMERS)})`,
		),
		check(
			'maintenance_entries_provider_check',
			sql`(${table.performer} = 'provider') = (${table.providerId} is not null)`,
		),
		check(
			'maintenance_entries_interval_unit_check',
			sql`${table.intervalUnit} in (${sqlList(INTERVAL_UNITS)})`,
		),
		check(
			'maintenance_entries_interval_count_check',
			sql`(${table.intervalUnit} = 'once') = (${table.intervalCount} is null) and (${table.intervalCount} is null or ${table.intervalCount} > 0)`,
		),
	],
);

/** Who looks after an entry. Without anyone, the whole board does. */
export const maintenanceResponsible = pgTable(
	'maintenance_responsible',
	{
		entryId: uuid('entry_id')
			.notNull()
			.references(() => maintenanceEntries.id, { onDelete: 'cascade' }),
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id),
	},
	(table) => [primaryKey({ columns: [table.entryId, table.userId] })],
);

/** The due dates of an entry: the open one, and the closed ones, which are its log. */
export const maintenanceDates = pgTable(
	'maintenance_dates',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		entryId: uuid('entry_id')
			.notNull()
			.references(() => maintenanceEntries.id, { onDelete: 'cascade' }),
		state: text('state', { enum: DATE_STATES }).notNull(),
		// As it was last moved.
		due: date('due', { mode: 'string' }).notNull(),
		// As the rhythm gave it: the one that counts.
		originalDue: date('original_due', { mode: 'string' }).notNull(),
		// Days and times in Berlin. A time is null when only the day is known.
		appointmentDate: date('appointment_date', { mode: 'string' }),
		appointmentTime: time('appointment_time'),
		outageFromDate: date('outage_from_date', { mode: 'string' }),
		outageFromTime: time('outage_from_time'),
		outageUntilDate: date('outage_until_date', { mode: 'string' }),
		outageUntilTime: time('outage_until_time'),
		// What is out of service.
		outageText: text('outage_text'),
		announcedOn: date('announced_on', { mode: 'string' }),
		doneOn: date('done_on', { mode: 'string' }),
		result: text('result', { enum: EXECUTION_RESULTS }),
		note: text('note'),
		participants: text('participants'),
		reportSeenAt: timestamp('report_seen_at', { withTimezone: true }),
		reportSeenBy: uuid('report_seen_by').references(() => users.id),
		dropReason: text('drop_reason'),
		// The date whose closing created this one: the next date, or a skipped one.
		createdByDateId: uuid('created_by_date_id').references((): AnyPgColumn => maintenanceDates.id),
		closedAt: timestamp('closed_at', { withTimezone: true }),
		closedBy: uuid('closed_by').references(() => users.id),
	},
	(table) => [
		index('maintenance_dates_entry_id_idx').on(table.entryId, table.due),
		// The net against two next dates. The lock of the entry is the rule.
		uniqueIndex('maintenance_dates_open_idx')
			.on(table.entryId)
			.where(sql`${table.state} = 'open'`),
		check('maintenance_dates_state_check', sql`${table.state} in (${sqlList(DATE_STATES)})`),
		check(
			'maintenance_dates_result_check',
			sql`${table.result} in (${sqlList(EXECUTION_RESULTS)})`,
		),
		check(
			'maintenance_dates_closed_check',
			sql`(${table.state} = 'open') = (${table.closedAt} is null)`,
		),
		check(
			'maintenance_dates_done_check',
			sql`num_nonnulls(${table.doneOn}, ${table.result}) = case when ${table.state} = 'done' then 2 else 0 end`,
		),
		check(
			'maintenance_dates_dropped_check',
			sql`(${table.state} = 'dropped') = (${table.dropReason} is not null)`,
		),
		check(
			'maintenance_dates_appointment_check',
			sql`${table.appointmentTime} is null or ${table.appointmentDate} is not null`,
		),
		// A start always comes with a text; without one there is nothing of an outage.
		check(
			'maintenance_dates_outage_check',
			sql`case when ${table.outageFromDate} is null
				then num_nonnulls(${table.outageFromTime}, ${table.outageUntilDate}, ${table.outageUntilTime}, ${table.outageText}) = 0
				else ${table.outageText} is not null and (${table.outageUntilTime} is null or ${table.outageUntilDate} is not null) end`,
		),
	],
);

/** What happened to an entry and its dates, without any text a person wrote. */
export const maintenanceEvents = pgTable(
	'maintenance_events',
	{
		// In the order the events were written.
		id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
		entryId: uuid('entry_id')
			.notNull()
			.references(() => maintenanceEntries.id, { onDelete: 'cascade' }),
		// No foreign key: the events of a removed date stay. Null for one of the entry itself.
		dateId: uuid('date_id'),
		actorId: uuid('actor_id')
			.notNull()
			.references(() => users.id),
		kind: text('kind', { enum: MAINTENANCE_EVENT_KINDS }).notNull(),
		data: jsonb('data').notNull().default({}),
		occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index('maintenance_events_entry_id_idx').on(table.entryId, table.id),
		check(
			'maintenance_events_kind_check',
			sql`${table.kind} in (${sqlList(MAINTENANCE_EVENT_KINDS)})`,
		),
	],
);

/** The weeks in which a weekly entry is checked. They never overlap: the routes see to it. */
export const maintenanceWeekPeriods = pgTable(
	'maintenance_week_periods',
	{
		entryId: uuid('entry_id')
			.notNull()
			.references(() => maintenanceEntries.id, { onDelete: 'cascade' }),
		// Weeks are named by their Monday.
		fromWeek: date('from_week', { mode: 'string' }).notNull(),
		// The last week that counts; null while the entry is in use.
		toWeek: date('to_week', { mode: 'string' }),
	},
	(table) => [
		primaryKey({ columns: [table.entryId, table.fromWeek] }),
		uniqueIndex('maintenance_week_periods_open_idx')
			.on(table.entryId)
			.where(sql`${table.toWeek} is null`),
		check('maintenance_week_periods_from_week_check', isMonday(table.fromWeek)),
		check(
			'maintenance_week_periods_to_week_check',
			sql`${isMonday(table.toWeek)} and ${table.toWeek} >= ${table.fromWeek}`,
		),
	],
);

/** The weeks confirmed in one step, which share their files. */
export const maintenanceConfirmations = pgTable(
	'maintenance_confirmations',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		entryId: uuid('entry_id')
			.notNull()
			.references(() => maintenanceEntries.id, { onDelete: 'cascade' }),
		createdBy: uuid('created_by')
			.notNull()
			.references(() => users.id),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [index('maintenance_confirmations_entry_id_idx').on(table.entryId)],
);

/** One confirmed or dropped week of a weekly entry. */
export const maintenanceWeeks = pgTable(
	'maintenance_weeks',
	{
		entryId: uuid('entry_id')
			.notNull()
			.references(() => maintenanceEntries.id, { onDelete: 'cascade' }),
		week: date('week', { mode: 'string' }).notNull(),
		state: text('state', { enum: MARK_STATES }).notNull(),
		result: text('result', { enum: EXECUTION_RESULTS }),
		note: text('note'),
		reason: text('reason'),
		// Set exactly for a confirmed week. No cascade: weeks go before their confirmation.
		confirmationId: uuid('confirmation_id').references(() => maintenanceConfirmations.id),
		markedBy: uuid('marked_by')
			.notNull()
			.references(() => users.id),
		markedAt: timestamp('marked_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		primaryKey({ columns: [table.entryId, table.week] }),
		index('maintenance_weeks_confirmation_id_idx').on(table.confirmationId),
		check('maintenance_weeks_week_check', isMonday(table.week)),
		check(
			'maintenance_weeks_state_check',
			sql`${table.state} in (${sqlList(MARK_STATES)}) and case when ${table.state} = 'confirmed'
				then num_nonnulls(${table.result}, ${table.confirmationId}) = 2 and ${table.reason} is null
				else num_nonnulls(${table.result}, ${table.note}, ${table.confirmationId}) = 0 and ${table.reason} is not null end`,
		),
		check(
			'maintenance_weeks_result_check',
			sql`${table.result} in (${sqlList(EXECUTION_RESULTS)})`,
		),
		check(
			'maintenance_weeks_defect_check',
			sql`${table.result} <> 'defect' or ${table.note} is not null`,
		),
	],
);

/**
 * The files of executions: of a date that was done, or of weeks confirmed in one step. Columns as
 * `task_attachments`.
 */
export const maintenanceFiles = pgTable(
	'maintenance_files',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		dateId: uuid('date_id').references(() => maintenanceDates.id, { onDelete: 'cascade' }),
		confirmationId: uuid('confirmation_id').references(() => maintenanceConfirmations.id, {
			onDelete: 'cascade',
		}),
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
	(table) => [
		index('maintenance_files_date_id_idx').on(table.dateId, table.createdAt),
		index('maintenance_files_confirmation_id_idx').on(table.confirmationId, table.createdAt),
		check(
			'maintenance_files_owner_check',
			sql`num_nonnulls(${table.dateId}, ${table.confirmationId}) = 1`,
		),
	],
);

/**
 * Which reminders were created: one per entry and date, or month. Notifications are deleted after
 * a while, so they cannot tell.
 */
export const maintenanceReminders = pgTable(
	'maintenance_reminders',
	{
		entryId: uuid('entry_id')
			.notNull()
			.references(() => maintenanceEntries.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: MAINTENANCE_REMINDER_KINDS }).notNull(),
		// The date and the day it is about, or the month of missing weeks.
		key: text('key').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		primaryKey({ columns: [table.entryId, table.kind, table.key] }),
		check(
			'maintenance_reminders_kind_check',
			sql`${table.kind} in (${sqlList(MAINTENANCE_REMINDER_KINDS)})`,
		),
	],
);
