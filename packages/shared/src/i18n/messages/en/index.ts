import { mail } from '#/i18n/messages/en/mail';
import { roles } from '#/i18n/messages/en/roles';
import { settings } from '#/i18n/messages/en/settings';
import type { Messages } from '#/i18n/translator';

/** The English catalog. Typed `Messages`, so a missing or extra key fails the type check. */
export const en: Messages = {
	...mail,
	...roles,
	...settings,
};
