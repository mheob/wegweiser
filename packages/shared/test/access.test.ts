import { describe, expect, it } from 'vite-plus/test';

import {
	DEFAULT_PROJECT_LEVELS,
	ROLES,
	appPermissionsOf,
	hasAppPermission,
	hasLevel,
	isSetupComplete,
	resolveAccessLevel,
} from '#/index';

describe(resolveAccessLevel, () => {
	it.each(ROLES)('gives the role %s its default level', (role) => {
		expect(
			resolveAccessLevel({ roleLevels: DEFAULT_PROJECT_LEVELS, roles: [role], visibility: 'all' }),
		).toBe(DEFAULT_PROJECT_LEVELS[role]);
	});

	it('takes the highest level of several roles', () => {
		expect(
			resolveAccessLevel({
				roleLevels: DEFAULT_PROJECT_LEVELS,
				roles: ['property_management', 'board'],
				visibility: 'all',
			}),
		).toBe('delete');
	});

	it('lets a person exception raise the level', () => {
		expect(
			resolveAccessLevel({
				personLevel: 'delete',
				roleLevels: DEFAULT_PROJECT_LEVELS,
				roles: ['property_management'],
				visibility: 'all',
			}),
		).toBe('delete');
	});

	it('never lowers the level by a person exception', () => {
		expect(
			resolveAccessLevel({
				personLevel: 'read',
				roleLevels: DEFAULT_PROJECT_LEVELS,
				roles: ['board'],
				visibility: 'all',
			}),
		).toBe('delete');
	});

	it('gives no access without a grant', () => {
		const base = { roleLevels: DEFAULT_PROJECT_LEVELS, visibility: 'all' } as const;

		expect(resolveAccessLevel({ ...base, roles: ['owner'] })).toBeNull();
		expect(resolveAccessLevel({ ...base, roles: [] })).toBeNull();
	});

	it('shows board-only content to the board only', () => {
		const base = { roleLevels: DEFAULT_PROJECT_LEVELS, visibility: 'board_only' } as const;

		expect(resolveAccessLevel({ ...base, roles: ['admin'] })).toBeNull();
		expect(resolveAccessLevel({ ...base, roles: ['admin', 'board'] })).toBe('manage');
		expect(
			resolveAccessLevel({ ...base, personLevel: 'manage', roles: ['property_management'] }),
		).toBeNull();
	});
});

describe(hasLevel, () => {
	it('compares levels', () => {
		expect(hasLevel('write', 'comment')).toBe(true);
		expect(hasLevel('comment', 'write')).toBe(false);
		expect(hasLevel(null, 'read')).toBe(false);
	});
});

describe(hasAppPermission, () => {
	it('grants app permissions by role', () => {
		expect(hasAppPermission(['admin'], 'users.manage')).toBe(true);
		expect(hasAppPermission(['board'], 'users.manage')).toBe(false);
		expect(hasAppPermission(['board'], 'amounts.read')).toBe(true);
		expect(hasAppPermission(['property_management'], 'amounts.read')).toBe(true);
	});

	it('keeps amounts from admins without a money role and from owners', () => {
		expect(hasAppPermission(['admin'], 'amounts.read')).toBe(false);
		expect(hasAppPermission(['owner'], 'amounts.read')).toBe(false);
	});
});

describe(appPermissionsOf, () => {
	it('gives service providers to the board and the property management only', () => {
		expect(appPermissionsOf(['board'])).toStrictEqual([
			'amounts.read',
			'providers.manage',
			'maintenance.manage',
		]);
		expect(appPermissionsOf(['property_management'])).toStrictEqual([
			'amounts.read',
			'providers.manage',
		]);
		expect(appPermissionsOf(['admin'])).toStrictEqual(['users.manage', 'projects.create']);
		expect(appPermissionsOf(['owner', 'resident', 'house_staff'])).toStrictEqual([]);
	});
});

describe('maintenance.manage', () => {
	it('belongs to the board alone', () => {
		expect(appPermissionsOf(['board'])).toContain('maintenance.manage');
		expect(appPermissionsOf(['admin'])).not.toContain('maintenance.manage');
		expect(appPermissionsOf(['property_management'])).not.toContain('maintenance.manage');
	});
});

describe(isSetupComplete, () => {
	it('decides when setup is complete', () => {
		expect(isSetupComplete({ passkeys: 1, password: false, sso: [], totp: false })).toBe(true);
		expect(isSetupComplete({ passkeys: 0, password: true, sso: [], totp: true })).toBe(true);
		expect(isSetupComplete({ passkeys: 0, password: false, sso: ['google'], totp: false })).toBe(
			true,
		);
		expect(isSetupComplete({ passkeys: 0, password: true, sso: [], totp: false })).toBe(false);
		expect(isSetupComplete({ passkeys: 0, password: false, sso: [], totp: false })).toBe(false);
	});
});
