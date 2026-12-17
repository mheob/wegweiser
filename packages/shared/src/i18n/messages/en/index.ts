import { access } from '#/i18n/messages/en/access';
import { auth } from '#/i18n/messages/en/auth';
import { common } from '#/i18n/messages/en/common';
import { mail } from '#/i18n/messages/en/mail';
import { pages } from '#/i18n/messages/en/pages';
import { people } from '#/i18n/messages/en/people';
import { roles } from '#/i18n/messages/en/roles';
import { security } from '#/i18n/messages/en/security';
import { settings } from '#/i18n/messages/en/settings';
import { shell } from '#/i18n/messages/en/shell';
import { status } from '#/i18n/messages/en/status';
import type { Messages } from '#/i18n/translator';

/** The English catalog. Typed `Messages`, so a missing or extra key fails the type check. */
export const en: Messages = {
	...access,
	...auth,
	...common,
	...mail,
	...pages,
	...people,
	...roles,
	...security,
	...settings,
	...shell,
	...status,
};
