import {
	type Locale,
	ROLES,
	type Translator,
	formatBerlinDate,
	roleSchema,
} from '@wegweiser/shared';
import { z } from 'zod';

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

/** Everything people hear about. Later stages add their kinds here. */
const NOTIFICATION_KINDS = {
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
type NotificationData<K extends NotificationKind> = z.infer<
	(typeof NOTIFICATION_KINDS)[K]['dataSchema']
>;

export type { NotificationData, NotificationKind, RenderedNotification };
export { NOTIFICATION_KINDS, taskAssignedSchema, taskCommentedSchema, taskDueSchema };
