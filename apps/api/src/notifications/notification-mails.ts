import { type Locale, type Translator, formatBerlinDate, getTranslator } from '@wegweiser/shared';

import type { OutgoingMail } from '#/mail/mail-sender';
import {
	NOTIFICATION_KINDS,
	type NotificationKind,
	type RenderedNotification,
} from '#/notifications/notification-kinds';

/** What a notification mail is made of. */
interface NotificationMailInput {
	/** The recipient's name. */
	readonly name: string;
	readonly locale: Locale;
	/** At least one, oldest first. */
	readonly items: readonly { readonly kind: NotificationKind; readonly data: unknown }[];
	readonly appOrigin: string;
	readonly mode: 'immediate' | 'daily';
	readonly now: Readonly<Date>;
}

/**
 * @param t - The recipient's translator.
 * @param input - What the mail is made of.
 * @param items - The items, rendered.
 * @returns The subject, and the line before the items if there is one.
 */
function headline(
	t: Translator,
	input: NotificationMailInput,
	items: readonly RenderedNotification[],
): { intro: string[]; subject: string } {
	if (input.mode === 'daily') {
		const date = formatBerlinDate(input.now, input.locale);
		return {
			intro: [t('notification.mail.daily.intro')],
			subject: t('notification.mail.daily.subject', { date }),
		};
	}
	if (items.length === 1) return { intro: [], subject: items[0].subject };
	const count = { count: items.length };
	return {
		intro: [t('notification.mail.several.intro', count)],
		subject: t('notification.mail.several.subject', count),
	};
}

/**
 * Writes the mail about one or more notifications, in the recipient's language: plain text, its
 * blocks separated by blank lines.
 *
 * @param input - What the mail is made of.
 * @returns The mail without its address.
 */
async function notificationMail(input: NotificationMailInput): Promise<Omit<OutgoingMail, 'to'>> {
	const { appOrigin, locale, mode, name } = input;
	const t = await getTranslator(locale);
	const items = input.items.map(({ data, kind }) =>
		NOTIFICATION_KINDS[kind].render(data, { locale, t }),
	);
	const { intro, subject } = headline(t, input, items);
	const text = [
		t('notification.mail.greeting', { name }),
		...intro,
		...items.map((item) => `${item.text}\n${appOrigin}${item.path}`),
		`${t('notification.mail.farewell')}\n${t('notification.mail.signature')}`,
		t(`notification.mail.${mode}.footer`, { url: `${appOrigin}/einstellungen` }),
	].join('\n\n');
	return { kind: mode === 'daily' ? 'digest' : 'notification', locale, subject, text };
}

export type { NotificationMailInput };
export { notificationMail };
