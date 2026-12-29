import { describe, expect, it } from 'vite-plus/test';

import { NAV_GROUPS, type NavGroup, tabItems, visibleGroups } from '#/shell/nav-items';

const MAX_TABS = 4; // corporate design: at most four tabs, "Mehr" beyond that
const ids = (groups: readonly NavGroup[]): readonly string[] => groups.map((group) => group.id);

describe('navigation groups', () => {
	it('shows a person without permissions only the Beirat group', () => {
		expect(ids(visibleGroups(NAV_GROUPS, () => false))).toStrictEqual(['board']);
	});

	it('drops a group whose entries are all hidden', () => {
		const admin = NAV_GROUPS.filter((group) => group.id === 'admin');

		expect(visibleGroups(admin, () => false)).toStrictEqual([]);
	});

	it('keeps the order of the groups', () => {
		expect(ids(visibleGroups(NAV_GROUPS, () => true))).toStrictEqual(['board', 'admin']);
	});

	it('puts the settings last in the tab bar', () => {
		const paths = tabItems(visibleGroups(NAV_GROUPS, () => true)).map((item) => item.path);

		expect(paths).toStrictEqual(['', 'projekte', 'personen', 'einstellungen']);
	});

	it('shows the overview, the projects and the settings in the tab bar without permissions', () => {
		const paths = tabItems(visibleGroups(NAV_GROUPS, () => false)).map((item) => item.path);

		expect(paths).toStrictEqual(['', 'projekte', 'einstellungen']);
	});

	it('shows "Meine Aufgaben" above the projects in the sidebar, not in the tab bar', () => {
		const groups = visibleGroups(NAV_GROUPS, () => true);

		expect(groups[0]?.items.map((item) => item.path)).toStrictEqual([
			'',
			'meine-aufgaben',
			'projekte',
		]);
		expect(tabItems(groups)).toHaveLength(MAX_TABS);
	});

	it('never needs "Mehr" with the entries of today', () => {
		for (const can of [() => true, () => false]) {
			expect(tabItems(visibleGroups(NAV_GROUPS, can)).length).toBeLessThanOrEqual(MAX_TABS);
		}
	});
});
