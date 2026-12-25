import { type Locale, ROLES, type Translator, roleSchema } from '@wegweiser/shared';
import { z } from 'zod';

const rolesChangedSchema = z.object({ roles: z.array(roleSchema) });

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
} as const;

type NotificationKind = keyof typeof NOTIFICATION_KINDS;
type NotificationData<K extends NotificationKind> = z.infer<
	(typeof NOTIFICATION_KINDS)[K]['dataSchema']
>;

export type { NotificationData, NotificationKind, RenderedNotification };
export { NOTIFICATION_KINDS };
