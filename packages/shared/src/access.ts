import { enum as zodEnum } from 'zod/mini';

import type { MessageKey } from '#/i18n/translator';
import type { Role } from '#/roles';

const NO_LEVEL = -1;

/** Ascending: each level includes the ones below it. */
export const ACCESS_LEVELS = ['read', 'comment', 'write', 'delete', 'manage'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

export const accessLevelSchema = zodEnum(ACCESS_LEVELS);

/**
 * @param level - An access level.
 * @returns The key of the message that names the level (`access.level.read`).
 */
export function accessLevelLabelKey(level: AccessLevel): MessageKey {
	return `access.level.${level}`;
}

/** The levels a new project starts with. Hauspersonal is granted per project. */
export const DEFAULT_PROJECT_LEVELS: Readonly<Record<Role, AccessLevel | null>> = {
	admin: 'manage',
	board: 'delete',
	house_staff: null,
	owner: null,
	property_management: 'write',
	resident: null,
};

export type Visibility = 'all' | 'board_only';

export interface ResolveAccessLevelInput {
	readonly roles: readonly Role[];
	readonly roleLevels: Readonly<Partial<Record<Role, AccessLevel | null>>>;
	readonly personLevel?: AccessLevel | null;
	readonly visibility: Visibility;
}

// Position of a level in `ACCESS_LEVELS`; -1 for no level.
export const accessLevelRank = (level: AccessLevel | null | undefined): number =>
	level === null || level === undefined ? NO_LEVEL : ACCESS_LEVELS.indexOf(level);

// The highest level of all roles and the person's exception (which only raises). Board-only content
// is visible to the role Beirat alone, whatever else a person has. No grant means `null`.
export function resolveAccessLevel(input: ResolveAccessLevelInput): AccessLevel | null {
	if (input.visibility === 'board_only' && !input.roles.includes('board')) return null;
	let best = accessLevelRank(input.personLevel);
	for (const role of input.roles) best = Math.max(best, accessLevelRank(input.roleLevels[role]));
	return ACCESS_LEVELS[best] ?? null;
}

export function hasLevel(actual: AccessLevel | null, needed: AccessLevel): boolean {
	return accessLevelRank(actual) >= accessLevelRank(needed);
}

export const APP_PERMISSIONS = [
	'users.manage',
	'projects.create',
	'amounts.read',
	'providers.manage',
	'maintenance.manage',
] as const;
export type AppPermission = (typeof APP_PERMISSIONS)[number];

export const APP_PERMISSION_ROLES: Readonly<Record<AppPermission, readonly Role[]>> = {
	'amounts.read': ['board', 'property_management'],
	'maintenance.manage': ['board'],
	'projects.create': ['admin'],
	'providers.manage': ['board', 'property_management'],
	'users.manage': ['admin'],
};

export function hasAppPermission(roles: readonly Role[], permission: AppPermission): boolean {
	return APP_PERMISSION_ROLES[permission].some((role) => roles.includes(role));
}

export function appPermissionsOf(roles: readonly Role[]): AppPermission[] {
	return APP_PERMISSIONS.filter((permission) => hasAppPermission(roles, permission));
}

export const SSO_PROVIDERS = ['google', 'microsoft'] as const;
export type SsoProvider = (typeof SSO_PROVIDERS)[number];

export interface SignInMethods {
	passkeys: number;
	password: boolean;
	totp: boolean;
	sso: SsoProvider[];
}

// Second factor is mandatory: a passkey, a password with an authenticator app, or a linked SSO account.
export function isSetupComplete(
	methods: Readonly<Omit<SignInMethods, 'sso'>> & { readonly sso: readonly SsoProvider[] },
): boolean {
	return methods.passkeys > 0 || (methods.password && methods.totp) || methods.sso.length > 0;
}
