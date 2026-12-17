import { type SQL, and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { type InvitationPurpose, invitations, users } from '#/db/schema';

/**
 * @param userId - The person.
 * @returns The condition of the person's links that are neither used nor revoked.
 */
function openOf(userId: string): SQL | undefined {
	return and(
		eq(invitations.userId, userId),
		isNull(invitations.usedAt),
		isNull(invitations.revokedAt),
	);
}

/** A new invitation link, by the hash of its token. */
export interface NewInvitation {
	readonly userId: string;
	readonly purpose: InvitationPurpose;
	readonly tokenHash: string;
	/** Null only for the first admin, whom nobody invited. */
	readonly createdBy: string | null;
	readonly expiresAt: Readonly<Date>;
}

/** The invitation links of people. Only the hash of a token reaches the database. */
export interface InvitationsRepository {
	/**
	 * Stores a new link and revokes the person's other open links in the same transaction, so a
	 * person has at most one link that works.
	 */
	readonly create: (input: NewInvitation) => Promise<void>;
	/**
	 * Uses a link up, atomically: only an unused, unrevoked, unexpired link of an active person
	 * counts, and only once. The link's address is then confirmed (`email_verified`).
	 *
	 * @returns The person's id, or `null` for every link that does not count.
	 */
	readonly consume: (tokenHash: string, now: Readonly<Date>) => Promise<string | null>;
	/** Revokes the person's open links. */
	readonly revokeOpen: (userId: string) => Promise<void>;
	/** @returns When the person's open link expires, or `null` without one. */
	readonly findOpen: (
		userId: string,
		now: Readonly<Date>,
	) => Promise<{ readonly expiresAt: Date } | null>;
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
export function createInvitationsRepository(db: Db): InvitationsRepository {
	return {
		async consume(tokenHash, now) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
			return db.transaction(async (tx) => {
				const activePeople = tx
					.select({ id: users.id })
					.from(users)
					.where(isNull(users.deactivatedAt));
				// One statement decides: of two requests with the same token, the second waits for the
				// first's row lock and then finds `used_at` set.
				const rows = await tx
					.update(invitations)
					.set({ usedAt: now })
					.where(
						and(
							eq(invitations.tokenHash, tokenHash),
							isNull(invitations.usedAt),
							isNull(invitations.revokedAt),
							gt(invitations.expiresAt, now),
							inArray(invitations.userId, activePeople),
						),
					)
					.returning({ userId: invitations.userId });
				const row = rows.at(0);
				if (row === undefined) return null;
				// The link reached the person's mailbox, so the address is theirs.
				await tx.update(users).set({ emailVerified: true }).where(eq(users.id, row.userId));
				return row.userId;
			});
		},

		async create(input) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- as above
			await db.transaction(async (tx) => {
				await tx
					.update(invitations)
					.set({ revokedAt: sql`now()` })
					.where(openOf(input.userId));
				await tx.insert(invitations).values({
					createdBy: input.createdBy,
					expiresAt: input.expiresAt,
					purpose: input.purpose,
					tokenHash: input.tokenHash,
					userId: input.userId,
				});
			});
		},

		async findOpen(userId, now) {
			const rows = await db
				.select({ expiresAt: invitations.expiresAt })
				.from(invitations)
				.where(and(openOf(userId), gt(invitations.expiresAt, now)))
				.orderBy(desc(invitations.createdAt))
				.limit(1);
			return rows.at(0) ?? null;
		},

		async revokeOpen(userId) {
			await db
				.update(invitations)
				.set({ revokedAt: sql`now()` })
				.where(openOf(userId));
		},
	};
}
