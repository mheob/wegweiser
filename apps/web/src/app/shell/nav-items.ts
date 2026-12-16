import type { IconName } from '../ui/icon-names';

export const NAV_ITEMS: readonly {
	readonly icon: IconName;
	readonly label: string;
	readonly path: string;
}[] = [
	{ icon: 'home', label: 'Übersicht', path: '' },
	{ icon: 'user', label: 'Einstellungen', path: 'einstellungen' },
];
