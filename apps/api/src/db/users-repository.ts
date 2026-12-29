import {
	APP_PERMISSION_ROLES,
	type Locale,
	ROLES,
	type Role,
	isSetupComplete,
} from '@wegweiser/shared';
import { and, eq, gt, inArray, isNull, lt, max, sql } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { isUniqueViolation } from '#/db/errors';
import {
	accounts,
	invitations,
	notificationSettings,
	notifications,
	passkeys,
	projectPersonLevels,
	sessions,
	twoFactors,
	userRoles,
	users,
} from '#/db/schema';
import { type ReadonlySignInMethods, loadSignInMethodsOf } from '#/db/sign-in-methods';
import { ANONYMIZED_NAME, anonymizedEmail } from '#/users/anonymized-person';

// The roles whose holders may manage people, and so count as admins.
const ADMIN_ROLES = [...APP_PERMISSION_ROLES['users.manage']];

// The key of the advisory lock that serializes every change that could leave no active admin. A
// fixed, arbitrary number; no other code takes an advisory lock.
const ADMIN_CHANGES_LOCK = 7_310_001;

// Drizzle's name of the unique constraint on `users.email`.
const UNIQUE_EMAIL = 'users_email_unique';

// Ids are `uuid` columns: Postgres refuses to compare one with text of another shape.
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;

/** A person and their roles. */
interface UserRecord {
	readonly id: string;
	readonly name: string;
	readonly email: string;
	readonly locale: Locale;
	/** In the order of `ROLES`. */
	readonly roles: readonly Role[];
	/** Null while the person is active. */
	readonly deactivatedAt: Readonly<Date> | null;
}

/** A person as the people list needs them. */
interface PersonRecord extends UserRecord {
	readonly methods: ReadonlySignInMethods;
	/** When the person's open link expires, or null without one. */
	readonly invitationExpiresAt: Readonly<Date> | null;
}

/** A new person. The address is already in lowercase. */
interface NewUser {
	readonly name: string;
	readonly email: string;
	readonly locale: Locale;
	readonly roles: readonly Role[];
}

/** People and their roles, for `UsersService`. */
interface UsersRepository {
	/**
	 * Runs `fn` in one transaction, with a repository and the database of that transaction.
	 *
	 * @returns What `fn` returns, after the commit.
	 */
	readonly transaction: <T>(fn: (repository: UsersRepository, tx: Db) => Promise<T>) => Promise<T>;
	/** @returns Every person who is not anonymized, unsorted. */
	readonly list: () => Promise<PersonRecord[]>;
	/**
	 * @returns The person, or `null`, also for an anonymized one. Any string is safe: only a UUID can
	 *   match.
	 */
	readonly findById: (id: string) => Promise<UserRecord | null>;
	/** @returns The new person's id. A taken address throws (`isEmailTaken`). */
	readonly insertUser: (input: NewUser) => Promise<string>;
	readonly replaceRoles: (userId: string, roles: readonly Role[]) => Promise<void>;
	/** Sets the language of the interface and of the mails the person gets. */
	readonly setLocale: (userId: string, locale: Locale) => Promise<void>;
	/** Records the introduction the person finished or skipped; never lowers a stored version. */
	readonly setIntroductionVersion: (userId: string, version: number) => Promise<void>;
	/**
	 * Waits until no other transaction changes admins, and holds that until this transaction ends.
	 * Only inside `transaction`.
	 */
	readonly lockAdminChanges: () => Promise<void>;
	/**
	 * @returns The number of active admins: people who may manage people, are not deactivated and
	 *   have completed their setup, so that they can sign in and act.
	 */
	readonly countActiveAdmins: () => Promise<number>;
	/** @returns Whether any person, deactivated or not, may manage people. */
	readonly hasAdmin: () => Promise<boolean>;
	/** @param email - In lowercase. */
	readonly emailExists: (email: string) => Promise<boolean>;
	/**
	 * Removes every way the person signs in: passkeys, password, linked accounts, authenticator
	 * apps (`two_factor_enabled` false) and sessions.
	 */
	readonly clearSignInMethods: (userId: string) => Promise<void>;
	readonly deleteSessions: (userId: string) => Promise<void>;
	/** @param at - When the person was deactivated, or `null` to activate them. */
	readonly setDeactivated: (userId: string, at: Readonly<Date> | null) => Promise<void>;
	/**
	 * Deletes everything personal about someone. The row stays, without a name or an address, because
	 * the history refers to it. Only inside `transaction`.
	 */
	readonly anonymize: (userId: string, at: Readonly<Date>) => Promise<void>;
}

/**
 * Whether `insertUser` failed because another person has the address, also when another request
 * inserted them after `emailExists` looked.
 *
 * @param error - Anything thrown.
 * @returns Whether it is the unique violation of `users.email`.
 */
function isEmailTaken(error: unknown): boolean {
	return isUniqueViolation(error, UNIQUE_EMAIL);
}

/**
 * @param db - The database.
 * @param userIds - The people.
 * @returns Each person's roles by id, in the order of `ROLES`.
 */
async function rolesOf(db: Db, userIds: readonly string[]): Promise<Map<string, Role[]>> {
	const rows = await db
		.select({ role: userRoles.role, userId: userRoles.userId })
		.from(userRoles)
		.where(inArray(userRoles.userId, [...userIds]));
	return new Map(
		userIds.map((id) => {
			const held = new Set(rows.filter((row) => row.userId === id).map((row) => row.role));
			return [id, ROLES.filter((role) => held.has(role))];
		}),
	);
}

/**
 * @param db - The database.
 * @returns When each person's open link expires, by id: unused, unrevoked and unexpired.
 */
async function openLinks(db: Db): Promise<Map<string, Date>> {
	const rows = await db
		.select({ expiresAt: max(invitations.expiresAt), userId: invitations.userId })
		.from(invitations)
		.where(
			and(
				isNull(invitations.usedAt),
				isNull(invitations.revokedAt),
				gt(invitations.expiresAt, sql`now()`),
			),
		)
		.groupBy(invitations.userId);
	const links = new Map<string, Date>();
	for (const { expiresAt, userId } of rows) if (expiresAt !== null) links.set(userId, expiresAt);
	return links;
}

/**
 * @param db - The database, or a transaction: the queries run one after another, as a transaction's
 *   queries share one connection.
 * @returns Every person who is not anonymized, unsorted.
 */
async function listPeople(db: Db): Promise<PersonRecord[]> {
	const rows = await db
		.select({
			deactivatedAt: users.deactivatedAt,
			email: users.email,
			id: users.id,
			locale: users.locale,
			name: users.name,
			twoFactorEnabled: users.twoFactorEnabled,
		})
		.from(users)
		.where(isNull(users.anonymizedAt));
	const ids: string[] = [];
	for (const { id } of rows) ids.push(id);
	const roles = await rolesOf(db, ids);
	const methods = await loadSignInMethodsOf(db, rows);
	const links = await openLinks(db);
	const people: PersonRecord[] = [];
	for (const [index, { deactivatedAt, email, id, locale, name }] of rows.entries()) {
		people.push({
			deactivatedAt,
			email,
			id,
			invitationExpiresAt: links.get(id) ?? null,
			locale,
			methods: methods[index],
			name,
			roles: roles.get(id) ?? [],
		});
	}
	return people;
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createUsersRepository(db: Db): UsersRepository {
	/** @param userId - The person whose ways to sign in go. */
	async function clearSignInMethods(userId: string): Promise<void> {
		await db.delete(passkeys).where(eq(passkeys.userId, userId));
		await db.delete(accounts).where(eq(accounts.userId, userId));
		await db.delete(twoFactors).where(eq(twoFactors.userId, userId));
		await db.delete(sessions).where(eq(sessions.userId, userId));
		await db.update(users).set({ twoFactorEnabled: false }).where(eq(users.id, userId));
	}

	return {
		async anonymize(userId, at) {
			await clearSignInMethods(userId);
			await db.delete(userRoles).where(eq(userRoles.userId, userId));
			await db.delete(invitations).where(eq(invitations.userId, userId));
			await db.delete(notificationSettings).where(eq(notificationSettings.userId, userId));
			await db.delete(notifications).where(eq(notifications.recipientId, userId));
			await db.delete(projectPersonLevels).where(eq(projectPersonLevels.userId, userId));
			await db
				.update(users)
				.set({
					anonymizedAt: at,
					email: anonymizedEmail(userId),
					emailVerified: false,
					image: null,
					name: ANONYMIZED_NAME,
				})
				.where(eq(users.id, userId));
		},

		clearSignInMethods,

		async countActiveAdmins() {
			const admins = await db
				.selectDistinct({ id: users.id, twoFactorEnabled: users.twoFactorEnabled })
				.from(users)
				.innerJoin(userRoles, eq(userRoles.userId, users.id))
				.where(and(isNull(users.deactivatedAt), inArray(userRoles.role, ADMIN_ROLES)));
			const methods = await loadSignInMethodsOf(db, admins);
			return methods.filter((own) => isSetupComplete(own)).length;
		},

		async deleteSessions(userId) {
			await db.delete(sessions).where(eq(sessions.userId, userId));
		},

		async emailExists(email) {
			const rows = await db
				.select({ id: users.id })
				.from(users)
				.where(eq(users.email, email))
				.limit(1);
			return rows.length > 0;
		},

		async findById(id) {
			if (!UUID.test(id)) return null;
			const rows = await db
				.select({
					deactivatedAt: users.deactivatedAt,
					email: users.email,
					id: users.id,
					locale: users.locale,
					name: users.name,
				})
				.from(users)
				.where(and(eq(users.id, id), isNull(users.anonymizedAt)));
			const user = rows.at(0);
			if (user === undefined) return null;
			const roles = await rolesOf(db, [id]);
			return { ...user, roles: roles.get(id) ?? [] };
		},

		async hasAdmin() {
			const rows = await db
				.select({ userId: userRoles.userId })
				.from(userRoles)
				.where(inArray(userRoles.role, ADMIN_ROLES))
				.limit(1);
			return rows.length > 0;
		},

		async insertUser(input) {
			const [{ id }] = await db
				.insert(users)
				.values({ email: input.email, locale: input.locale, name: input.name })
				.returning({ id: users.id });
			await db.insert(userRoles).values(input.roles.map((role) => ({ role, userId: id })));
			return id;
		},

		async list() {
			return listPeople(db);
		},

		async lockAdminChanges() {
			// Transaction-scoped: Postgres releases it at commit or rollback, and it works behind a
			// pooler in transaction mode (Neon), unlike a session lock.
			await db.execute(sql`select pg_advisory_xact_lock(${ADMIN_CHANGES_LOCK})`);
		},

		async replaceRoles(userId, roles) {
			await db.delete(userRoles).where(eq(userRoles.userId, userId));
			await db.insert(userRoles).values(roles.map((role) => ({ role, userId })));
		},

		async setLocale(userId, locale) {
			await db.update(users).set({ locale }).where(eq(users.id, userId));
		},

		async setIntroductionVersion(userId, version) {
			await db
				.update(users)
				.set({ introductionVersion: version })
				.where(and(eq(users.id, userId), lt(users.introductionVersion, version)));
		},

		async setDeactivated(userId, at) {
			await db.update(users).set({ deactivatedAt: at }).where(eq(users.id, userId));
		},

		async transaction(fn) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
			return db.transaction(async (tx) => fn(createUsersRepository(tx), tx));
		},
	};
}

export type { NewUser, PersonRecord, UserRecord, UsersRepository };
export { createUsersRepository, isEmailTaken };
