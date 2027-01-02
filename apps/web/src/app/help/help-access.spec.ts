import { TestBed } from '@angular/core/testing';
import type { Guide, GuideId, MeResponse } from '@wegweiser/shared';
import { findGuide } from '@wegweiser/shared';
import { assert, describe, expect, it } from 'vite-plus/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { HelpAccess } from '#/help/help-access';

/**
 * @param me - The person, or `null` for nobody.
 * @returns The access service for that person.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a spec
function accessFor(me: MeResponse | null): HelpAccess {
	TestBed.configureTestingModule({ providers: [provideFakeSession(me)] });
	return TestBed.inject(HelpAccess);
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the service of a spec
const ids = (access: HelpAccess): string[] =>
	access.groups().flatMap((group) => group.guides.map((guide) => guide.id));

/**
 * @param id - A guide id.
 * @returns The guide.
 */
function guideOf(id: GuideId): Guide {
	const guide = findGuide(id);
	assert(guide !== undefined);
	return guide;
}

describe(HelpAccess, () => {
	it('shows a signed-out visitor the sign-in guides and the public terms only', () => {
		const access = accessFor(null);

		expect(access.member()).toBe(false);
		expect(access.groups().map((group) => group.topic)).toStrictEqual(['signIn']);
		expect(ids(access)).toStrictEqual([
			'sign-in-passkey',
			'sign-in-authenticator',
			'sign-in-sso',
			'sign-in-locked-out',
		]);
		expect(access.glossary().map((entry) => entry.id)).toStrictEqual(['authenticator', 'passkey']);
	});

	it('treats a person with an open setup like a visitor', () => {
		const access = accessFor({ ...BOARD_ME, setupComplete: false });

		expect(access.member()).toBe(false);
		expect(access.groups().map((group) => group.topic)).toStrictEqual(['signIn']);
	});

	it('hides the admin guides from a board member', () => {
		const access = accessFor(BOARD_ME);

		expect(access.groups().map((group) => group.topic)).toStrictEqual([
			'signIn',
			'settings',
			'projects',
			'maintenance',
		]);
		expect(ids(access)).toContain('settings-notifications');
		expect(ids(access).filter((id) => id.startsWith('admin-'))).toStrictEqual([]);
		expect(access.glossary()).toHaveLength(19);
	});

	it('shows the guide about service providers only to those who may see them', () => {
		expect(ids(accessFor(BOARD_ME))).toContain('projects-providers');

		TestBed.resetTestingModule();
		const admin = accessFor(ADMIN_ME);

		expect(ids(admin)).not.toContain('projects-providers');
		expect(admin.canSee(guideOf('projects-providers'))).toBe(false);
	});

	it('shows an admin the guides of the administration', () => {
		const access = accessFor(ADMIN_ME);

		expect(access.groups().map((group) => group.topic)).toStrictEqual([
			'signIn',
			'settings',
			'projects',
			'admin',
		]);
		expect(ids(access)).toStrictEqual(
			expect.arrayContaining(['admin-delete-data', 'admin-history', 'settings-notifications']),
		);
	});

	it('lets a visitor open a public guide but not an admin guide', () => {
		const access = accessFor(null);

		expect(access.canSee(guideOf('sign-in-passkey'))).toBe(true);
		expect(access.canSee(guideOf('admin-invite'))).toBe(false);
	});

	it('lets an admin open an admin guide', () => {
		expect(accessFor(ADMIN_ME).canSee(guideOf('admin-invite'))).toBe(true);
	});
});
