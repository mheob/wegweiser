import type { AppPermission, MessageKey } from '@wegweiser/shared';

import type { IconName } from '#/ui/icon-names';

export const NAV_ITEMS: readonly {
	readonly icon: IconName;
	/** The message of the item's text. */
	readonly labelKey: MessageKey;
	/** The app permission the item needs; without one, every signed-in person sees it. */
	readonly permission?: AppPermission;
	readonly path: string;
}[] = [
	{ icon: 'home', labelKey: 'shell.nav.overview', path: '' },
	{ icon: 'user', labelKey: 'shell.nav.settings', path: 'einstellungen' },
	{ icon: 'users', labelKey: 'shell.nav.people', path: 'personen', permission: 'users.manage' },
];
