import { describe, expect, it } from 'vite-plus/test';

import { ACCESS_LEVELS, ROLES, accessLevelLabelKey, loadMessages, roleLabelKey } from '#/index';

describe(roleLabelKey, () => {
	it.each(ROLES)('names %s in every language', async (role) => {
		const german = await loadMessages('de');
		const english = await loadMessages('en');

		expect(german[roleLabelKey(role)]).toMatch(/\S/u);
		expect(english[roleLabelKey(role)]).toMatch(/\S/u);
	});

	it('names the roles as the old labels did', async () => {
		const german = await loadMessages('de');

		expect(ROLES.map((role) => german[roleLabelKey(role)])).toStrictEqual([
			'Beirat',
			'Hausverwaltung',
			'Eigentümer',
			'Bewohner',
			'Hauspersonal',
			'Admin',
		]);
	});
});

describe(accessLevelLabelKey, () => {
	it('names every access level in German and English', async () => {
		const german = await loadMessages('de');
		const english = await loadMessages('en');

		expect(ACCESS_LEVELS.map((level) => german[accessLevelLabelKey(level)])).toStrictEqual([
			'Lesen',
			'Kommentieren',
			'Bearbeiten',
			'Löschen',
			'Verwalten',
		]);
		expect(ACCESS_LEVELS.map((level) => english[accessLevelLabelKey(level)])).toStrictEqual([
			'Read',
			'Comment',
			'Edit',
			'Delete',
			'Manage',
		]);
	});
});
