import type { AppPermission, MessageKey } from '@wegweiser/shared';

import type { IconName } from '#/ui/icon-names';

export interface NavItem {
	readonly icon: IconName;
	/** The message of the item's text. */
	readonly labelKey: MessageKey;
	readonly path: string;
	/** The name of the guided tour's step that points at this entry (`data-tour`). */
	readonly tourAnchor?: string;
	/** The app permission the item needs; without one, every signed-in person sees it. */
	readonly permission?: AppPermission;
	/** `false` keeps it out of the tab bar, which holds four entries; a page links to it instead. */
	readonly tabBar?: false;
}

export interface NavGroup {
	readonly id: 'admin' | 'board';
	/** The message of the group's title. */
	readonly labelKey: MessageKey;
	readonly items: readonly NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
	{
		id: 'board',
		items: [
			{ icon: 'home', labelKey: 'shell.nav.overview', path: '' },
			{ icon: 'tasks', labelKey: 'shell.nav.myTasks', path: 'meine-aufgaben', tabBar: false },
			{ icon: 'folder', labelKey: 'shell.nav.projects', path: 'projekte', tourAnchor: 'projects' },
			{
				icon: 'building',
				labelKey: 'shell.nav.providers',
				path: 'dienstleister',
				permission: 'providers.manage',
				tabBar: false,
				tourAnchor: 'providers',
			},
			{
				icon: 'wrench',
				labelKey: 'shell.nav.maintenance',
				path: 'wartung',
				permission: 'maintenance.manage',
				tabBar: false,
				tourAnchor: 'maintenance',
			},
		],
		labelKey: 'shell.group.board',
	},
	{
		id: 'admin',
		items: [
			{
				icon: 'users',
				labelKey: 'shell.nav.people',
				path: 'personen',
				permission: 'users.manage',
				tourAnchor: 'people',
			},
		],
		labelKey: 'shell.group.admin',
	},
];

/** The settings sit outside the groups: the sidebar shows them in the user card, the tab bar as the last tab. */
export const SETTINGS_ITEM: NavItem = {
	icon: 'user',
	labelKey: 'shell.nav.settings',
	path: 'einstellungen',
};

/**
 * The groups with the entries the person may see; a group left without entries is dropped.
 * @param groups - The groups in display order.
 * @param can - Whether the person holds the permission.
 * @returns The groups to show.
 */
export function visibleGroups(
	groups: readonly NavGroup[],
	can: (permission: AppPermission) => boolean,
): readonly NavGroup[] {
	return groups.flatMap((group) => {
		const items = group.items.filter(
			(item) => item.permission === undefined || can(item.permission),
		);
		return items.length > 0 ? [{ ...group, items }] : [];
	});
}

/**
 * The entries of the tab bar: the entries of the groups in order, without those that stay out of it,
 * then the settings.
 * @param groups - The groups to show.
 * @returns The tabs.
 */
export function tabItems(groups: readonly NavGroup[]): readonly NavItem[] {
	const items = groups.flatMap((group) => group.items);
	return [...items.filter((item) => item.tabBar !== false), SETTINGS_ITEM];
}
