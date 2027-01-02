/* oxlint-disable import/max-dependencies -- one file per namespace */
import { access } from '#/i18n/messages/en/access';
import { audit } from '#/i18n/messages/en/audit';
import { auth } from '#/i18n/messages/en/auth';
import { common } from '#/i18n/messages/en/common';
import { editor } from '#/i18n/messages/en/editor';
import { help } from '#/i18n/messages/en/help';
import { mail } from '#/i18n/messages/en/mail';
import { maintenance } from '#/i18n/messages/en/maintenance';
import { notification } from '#/i18n/messages/en/notification';
import { pages } from '#/i18n/messages/en/pages';
import { people } from '#/i18n/messages/en/people';
import { projects } from '#/i18n/messages/en/projects';
import { providers } from '#/i18n/messages/en/providers';
import { roles } from '#/i18n/messages/en/roles';
import { security } from '#/i18n/messages/en/security';
import { settings } from '#/i18n/messages/en/settings';
import { shell } from '#/i18n/messages/en/shell';
import { status } from '#/i18n/messages/en/status';
import { tasks } from '#/i18n/messages/en/tasks';
import { tour } from '#/i18n/messages/en/tour';
import type { Messages } from '#/i18n/translator';

/**
 * The English catalog. Typed `Messages`, so a missing key fails the type check; the catalog guard
 * (`packages/shared/test/messages.test.ts`) also catches an extra key, which the spreads let through.
 */
export const en: Messages = {
	...access,
	...audit,
	...auth,
	...common,
	...editor,
	...help,
	...mail,
	...maintenance,
	...notification,
	...pages,
	...people,
	...projects,
	...providers,
	...roles,
	...security,
	...settings,
	...shell,
	...status,
	...tasks,
	...tour,
};
