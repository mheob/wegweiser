import {
	type Locale,
	ROLES,
	type Translator,
	formatBerlinDate,
	roleSchema,
} from '@wegweiser/shared';
import { z } from 'zod';

import type { MaintenanceReminderKind } from '#/maintenance/maintenance-reminder-rules';

const rolesChangedSchema = z.object({ roles: z.array(roleSchema) });

const taskAssignedSchema = z.object({ name: z.string(), taskId: z.uuid() });
const taskCommentedSchema = taskAssignedSchema;
const taskDueSchema = taskAssignedSchema.extend({ due: z.iso.date() });

/**
 * @param taskId - A task.
 * @returns The page of the task.
 */
function taskPath(taskId: string): string {
	return `/aufgaben/${taskId}`;
}

/** What a reminder of the maintenance is about: `key` tells whether it still is due. */
const maintenanceReminderSchema = z.object({
	/** The day it is about, if there is one. The mail does not name it. */
	date: z.iso.date().optional(),
	entryId: z.uuid(),
	key: z.string(),
	name: z.string(),
});

/** What a kind needs to write its text. */
interface RenderContext {
	readonly t: Translator;
	readonly locale: Locale;
}

/** One notification as the recipient reads it. */
interface RenderedNotification {
	readonly subject: string;
	readonly text: string;
	/** The page it leads to, below the app's origin. */
	readonly path: string;
}

/**
 * @param reminder - What the board is reminded of.
 * @returns The kind of its notification, which names the entry and the link only.
 */
function maintenanceReminder(reminder: MaintenanceReminderKind): {
	readonly dataSchema: typeof maintenanceReminderSchema;
	readonly render: (data: unknown, context: RenderContext) => RenderedNotification;
} {
	return {
		dataSchema: maintenanceReminderSchema,
		render(data, { t }) {
			const { entryId, name } = maintenanceReminderSchema.parse(data);
			return {
				path: `/wartung/${entryId}`,
				subject: t(`notification.maintenance.${reminder}.subject`, { name }),
				text: t(`notification.maintenance.${reminder}.text`, { name }),
			};
		},
	};
}

/** Everything people hear about. Later stages add their kinds here. */
const NOTIFICATION_KINDS = {
	'maintenance.announce': maintenanceReminder('announce'),
	'maintenance.appointment': maintenanceReminder('appointment'),
	'maintenance.overdue': maintenanceReminder('overdue'),
	'maintenance.report': maintenanceReminder('report'),
	'maintenance.weeks': maintenanceReminder('weeks'),
	'roles.changed': {
		dataSchema: rolesChangedSchema,
		render(data: unknown, { t }: RenderContext): RenderedNotification {
			const { roles } = rolesChangedSchema.parse(data);
			const labels = ROLES.filter((role) => roles.includes(role)).map((role) => t(`roles.${role}`));
			return {
				path: '/',
				subject: t('notification.roles.changed.subject'),
				text: t('notification.roles.changed.text', { labels: labels.join(', ') }),
			};
		},
	},
	'task.assigned': {
		dataSchema: taskAssignedSchema,
		render(data: unknown, { t }: RenderContext): RenderedNotification {
			const { name, taskId } = taskAssignedSchema.parse(data);
			return {
				path: taskPath(taskId),
				subject: t('notification.task.assigned.subject', { name }),
				text: t('notification.task.assigned.text', { name }),
			};
		},
	},
	'task.commented': {
		dataSchema: taskCommentedSchema,
		render(data: unknown, { t }: RenderContext): RenderedNotification {
			const { name, taskId } = taskCommentedSchema.parse(data);
			return {
				path: taskPath(taskId),
				subject: t('notification.task.commented.subject', { name }),
				text: t('notification.task.commented.text', { name }),
			};
		},
	},
	'task.due': {
		dataSchema: taskDueSchema,
		render(data: unknown, { locale, t }: RenderContext): RenderedNotification {
			const { due, name, taskId } = taskDueSchema.parse(data);
			// Noon UTC is the same day in Berlin.
			const date = formatBerlinDate(new Date(`${due}T12:00:00Z`), locale);
			return {
				path: taskPath(taskId),
				subject: t('notification.task.due.subject', { name }),
				text: t('notification.task.due.text', { date, name }),
			};
		},
	},
} as const;

type NotificationKind = keyof typeof NOTIFICATION_KINDS;

/** The notification of each reminder of the maintenance. */
const REMINDER_NOTIFICATIONS = {
	announce: 'maintenance.announce',
	appointment: 'maintenance.appointment',
	overdue: 'maintenance.overdue',
	report: 'maintenance.report',
	weeks: 'maintenance.weeks',
} as const satisfies Record<MaintenanceReminderKind, NotificationKind>;

type NotificationData<K extends NotificationKind> = z.infer<
	(typeof NOTIFICATION_KINDS)[K]['dataSchema']
>;

export type { NotificationData, NotificationKind, RenderedNotification };
export {
	maintenanceReminderSchema,
	NOTIFICATION_KINDS,
	REMINDER_NOTIFICATIONS,
	taskAssignedSchema,
	taskCommentedSchema,
	taskDueSchema,
};
