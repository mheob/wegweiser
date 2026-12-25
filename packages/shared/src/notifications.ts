// zod/mini with named imports, as in `#/api`.
import { boolean, enum as zodEnum, object, type infer as Infer } from 'zod/mini';

/** How a person hears about changes by e-mail: at once, in one digest a day, or not at all. */
const NOTIFICATION_MODES = ['immediate', 'daily', 'off'] as const;
type NotificationMode = (typeof NOTIFICATION_MODES)[number];

/** The mode of a person who never chose one, so that nobody is flooded on the first day. */
const DEFAULT_NOTIFICATION_MODE: NotificationMode = 'daily';

const notificationModeSchema = zodEnum(NOTIFICATION_MODES);

const notificationSettingsResponseSchema = object({
	email: notificationModeSchema,
	/** Whether the app can send mail at all; without a mail service the setting has no effect yet. */
	mailEnabled: boolean(),
});
type NotificationSettingsResponse = Infer<typeof notificationSettingsResponseSchema>;

const notificationSettingsRequestSchema = object({ email: notificationModeSchema });
type NotificationSettingsRequest = Infer<typeof notificationSettingsRequestSchema>;

export type { NotificationMode, NotificationSettingsResponse, NotificationSettingsRequest };
export {
	NOTIFICATION_MODES,
	DEFAULT_NOTIFICATION_MODE,
	notificationSettingsResponseSchema,
	notificationSettingsRequestSchema,
};
