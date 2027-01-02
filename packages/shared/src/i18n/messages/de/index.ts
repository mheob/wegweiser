import { access } from '#/i18n/messages/de/access';
import { audit } from '#/i18n/messages/de/audit';
import { auth } from '#/i18n/messages/de/auth';
import { common } from '#/i18n/messages/de/common';
import { editor } from '#/i18n/messages/de/editor';
import { help } from '#/i18n/messages/de/help';
import { mail } from '#/i18n/messages/de/mail';
import { maintenance } from '#/i18n/messages/de/maintenance';
import { notification } from '#/i18n/messages/de/notification';
import { pages } from '#/i18n/messages/de/pages';
import { people } from '#/i18n/messages/de/people';
import { projects } from '#/i18n/messages/de/projects';
import { providers } from '#/i18n/messages/de/providers';
import { roles } from '#/i18n/messages/de/roles';
import { security } from '#/i18n/messages/de/security';
import { settings } from '#/i18n/messages/de/settings';
import { shell } from '#/i18n/messages/de/shell';
import { status } from '#/i18n/messages/de/status';
import { tasks } from '#/i18n/messages/de/tasks';
import { tour } from '#/i18n/messages/de/tour';

/**
 * The German catalog, the source of every key and the fallback of every other language. One file
 * per namespace (the first segment of a key), spread into one object.
 */
export const de = {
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
} as const;
