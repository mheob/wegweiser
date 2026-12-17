import type { AppPermission } from '@wegweiser/shared';

import type { IconName } from '#/ui/icon-names';

export const NAV_ITEMS: readonly {
	readonly icon: IconName;
	readonly label: string;
	/** The app permission the item needs; without one, every signed-in person sees it. */
	readonly permission?: AppPermission;
	readonly path: string;
}[] = [
	{ icon: 'home', label: 'Übersicht', path: '' },
	{ icon: 'user', label: 'Einstellungen', path: 'einstellungen' },
	{ icon: 'users', label: 'Personen', path: 'personen', permission: 'users.manage' },
];
