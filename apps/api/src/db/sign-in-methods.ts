import {
	type Locale,
	ROLES,
	type Role,
	SSO_PROVIDERS,
	type SignInMethods,
	type SsoProvider,
} from '@wegweiser/shared';
import { and, count, eq, inArray } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { accounts, passkeys, twoFactors, userRoles, users } from '#/db/schema';

/** Better Auth's provider id of the account that holds the password hash. */
const CREDENTIAL_PROVIDER = 'credential';

// Ids are `uuid` columns: Postgres refuses to compare one with text of another shape.
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;

/**
 * A person's roles, in the order of `ROLES`, so that every answer lists them the same way.
 *
 * @param db - The database.
 * @param userId - The person.
 * @returns The roles; `user_roles` is their only source.
 */
async function loadRoles(db: Db, userId: string): Promise<Role[]> {
	const rows = await db
		.select({ role: userRoles.role })
		.from(userRoles)
		.where(eq(userRoles.userId, userId));
	const held = new Set(rows.map((row) => row.role));
	return ROLES.filter((role) => held.has(role));
}

/**
 * @param db - The database.
 * @param userId - The person.
 * @returns How many passkeys the person has.
 */
async function countPasskeys(db: Db, userId: string): Promise<number> {
	const [{ value }] = await db
		.select({ value: count() })
		.from(passkeys)
		.where(eq(passkeys.userId, userId));
	return value;
}

/**
 * @param db - The database.
 * @param userId - The person.
 * @returns The provider ids of the person's accounts: `credential` for the password, and the linked
 *   SSO providers.
 */
async function loadProviderIds(db: Db, userId: string): Promise<Set<string>> {
	const rows = await db
		.select({ providerId: accounts.providerId })
		.from(accounts)
		.where(eq(accounts.userId, userId));
	return new Set(rows.map((row) => row.providerId));
}

/**
 * @param db - The database.
 * @param userId - The person.
 * @returns Whether the person verified their authenticator app with a first code. Better Auth
 *   writes `verified: false` when the app is added.
 */
async function hasVerifiedTotp(db: Db, userId: string): Promise<boolean> {
	const rows = await db
		.select({ id: twoFactors.id })
		.from(twoFactors)
		.where(and(eq(twoFactors.userId, userId), eq(twoFactors.verified, true)))
		.limit(1);
	return rows.length > 0;
}

/** What the database holds about a person's sign-in methods. */
interface MethodRows {
	readonly passkeys: number;
	readonly providerIds: ReadonlySet<string>;
	readonly totpVerified: boolean;
	readonly twoFactorEnabled: boolean;
}

/**
 * The one place that says which rows count as which sign-in method.
 *
 * @param rows - What the database holds about the person.
 * @returns The methods. An authenticator app counts only when it is verified and Better Auth asks
 *   for its code at sign-in (`two_factor_enabled`); a password counts with its `credential` account;
 *   linked accounts count per provider, in the order of `SSO_PROVIDERS`.
 */
function methodsFrom(rows: MethodRows): SignInMethods {
	return {
		passkeys: rows.passkeys,
		password: rows.providerIds.has(CREDENTIAL_PROVIDER),
		sso: SSO_PROVIDERS.filter((provider) => rows.providerIds.has(provider)),
		totp: rows.twoFactorEnabled && rows.totpVerified,
	};
}

/**
 * A person's sign-in methods.
 *
 * @param db - The database.
 * @param userId - The person.
 * @param twoFactorEnabled - `users.two_factor_enabled` of the person.
 * @returns The methods, as `methodsFrom` counts them.
 */
async function loadMethods(
	db: Db,
	userId: string,
	twoFactorEnabled: boolean,
): Promise<SignInMethods> {
	const [passkeyCount, providerIds, totpVerified] = await Promise.all([
		countPasskeys(db, userId),
		loadProviderIds(db, userId),
		hasVerifiedTotp(db, userId),
	]);
	return methodsFrom({ passkeys: passkeyCount, providerIds, totpVerified, twoFactorEnabled });
}

/**
 * @param rows - Accounts: their person and provider.
 * @returns The provider ids of each person's accounts, by the person's id.
 */
function providerIdsByUser(
	rows: readonly { readonly providerId: string; readonly userId: string }[],
): Map<string, Set<string>> {
	const byUser = new Map<string, Set<string>>();
	for (const { providerId, userId } of rows) {
		const own = byUser.get(userId) ?? new Set<string>();
		own.add(providerId);
		byUser.set(userId, own);
	}
	return byUser;
}

/** A person whose sign-in methods `loadSignInMethodsOf` loads. */
export interface MethodOwner {
	readonly id: string;
	/** `users.two_factor_enabled` of the person. */
	readonly twoFactorEnabled: boolean;
}

/** `SignInMethods`, to read only. */
export type ReadonlySignInMethods = Readonly<Omit<SignInMethods, 'sso'>> & {
	readonly sso: readonly SsoProvider[];
};

/**
 * The sign-in methods of several people at once, with three queries in all: for the people list
 * and the count of admins. The queries run one after another, so that it works inside a
 * transaction, whose queries share one connection.
 *
 * @param db - The database, or a transaction.
 * @param people - The people.
 * @returns Each person's methods, in the order of `people`, as `loadPrincipalData` counts them.
 */
export async function loadSignInMethodsOf(
	db: Db,
	people: readonly MethodOwner[],
): Promise<ReadonlySignInMethods[]> {
	const ids = people.map((person) => person.id);
	const passkeyRows = await db
		.select({ userId: passkeys.userId, value: count() })
		.from(passkeys)
		.where(inArray(passkeys.userId, ids))
		.groupBy(passkeys.userId);
	const accountRows = await db
		.select({ providerId: accounts.providerId, userId: accounts.userId })
		.from(accounts)
		.where(inArray(accounts.userId, ids));
	const totpRows = await db
		.selectDistinct({ userId: twoFactors.userId })
		.from(twoFactors)
		.where(and(inArray(twoFactors.userId, ids), eq(twoFactors.verified, true)));
	const passkeyCounts = new Map(passkeyRows.map((row) => [row.userId, row.value]));
	const verified = new Set(totpRows.map((row) => row.userId));
	const providerIds = providerIdsByUser(accountRows);
	return people.map((person) =>
		methodsFrom({
			passkeys: passkeyCounts.get(person.id) ?? 0,
			providerIds: providerIds.get(person.id) ?? new Set(),
			totpVerified: verified.has(person.id),
			twoFactorEnabled: person.twoFactorEnabled,
		}),
	);
}

/** What the session guard and `/api/me` need to know about a person. */
export interface PrincipalData {
	readonly name: string;
	readonly email: string;
	readonly introductionVersion: number;
	readonly locale: Locale;
	/** In the order of `ROLES`. */
	readonly roles: Role[];
	readonly methods: SignInMethods;
	readonly deactivated: boolean;
}

/**
 * Loads what the session guard and `/api/me` need about a person.
 *
 * @param db - The database.
 * @param userId - The person's id.
 * @returns The person's name, address, language, roles, sign-in methods and whether they are
 *   deactivated, or `null` when no such person exists.
 */
export async function loadPrincipalData(db: Db, userId: string): Promise<PrincipalData | null> {
	const rows = await db
		.select({
			deactivatedAt: users.deactivatedAt,
			email: users.email,
			introductionVersion: users.introductionVersion,
			locale: users.locale,
			name: users.name,
			twoFactorEnabled: users.twoFactorEnabled,
		})
		.from(users)
		.where(eq(users.id, userId));
	const user = rows.at(0);
	if (user === undefined) return null;
	const [roles, methods] = await Promise.all([
		loadRoles(db, userId),
		loadMethods(db, userId, user.twoFactorEnabled),
	]);
	return {
		deactivated: user.deactivatedAt !== null,
		email: user.email,
		introductionVersion: user.introductionVersion,
		locale: user.locale,
		methods,
		name: user.name,
		roles,
	};
}

/**
 * Finds a person by e-mail address. Addresses are stored in lowercase, so the lookup is too.
 *
 * @param db - The database.
 * @param email - The address, in any case.
 * @returns The person's id, or `null`.
 */
export async function findUserIdByEmail(db: Db, email: string): Promise<string | null> {
	const rows = await db
		.select({ id: users.id })
		.from(users)
		.where(eq(users.email, email.toLowerCase()));
	return rows.at(0)?.id ?? null;
}

/**
 * The provider of one of a person's accounts, as `/unlink-account` names it: by the row's id.
 *
 * @param db - The database.
 * @param userId - The person.
 * @param accountId - The id of the `accounts` row, in any shape a client sends.
 * @returns `credential`, `google` or `microsoft`, or `null` when the person has no such account.
 */
export async function findAccountProvider(
	db: Db,
	userId: string,
	accountId: string,
): Promise<string | null> {
	if (!UUID.test(accountId)) return null;
	const rows = await db
		.select({ providerId: accounts.providerId })
		.from(accounts)
		.where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
	return rows.at(0)?.providerId ?? null;
}

/**
 * @param db - The database.
 * @param userId - The person.
 * @param passkeyId - The id of the `passkeys` row, in any shape a client sends.
 * @returns Whether the passkey is one of the person's.
 */
export async function isOwnPasskey(db: Db, userId: string, passkeyId: string): Promise<boolean> {
	if (!UUID.test(passkeyId)) return false;
	const rows = await db
		.select({ id: passkeys.id })
		.from(passkeys)
		.where(and(eq(passkeys.id, passkeyId), eq(passkeys.userId, userId)));
	return rows.length > 0;
}

/**
 * Removes a person's password: the `credential` account that holds its hash.
 *
 * @param db - The database.
 * @param userId - The person.
 */
export async function deletePassword(db: Db, userId: string): Promise<void> {
	await db
		.delete(accounts)
		.where(and(eq(accounts.userId, userId), eq(accounts.providerId, CREDENTIAL_PROVIDER)));
}

export { CREDENTIAL_PROVIDER };
