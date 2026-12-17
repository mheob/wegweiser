import { ROLES } from '@wegweiser/shared';
import { type SQL, sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from '#/db/auth-tables';

// Our own tables next to Better Auth's: roles and invitations.

/**
 * The values of a check constraint. They are constants of the code, so they go into the DDL as
 * literals.
 *
 * @param values - The allowed values.
 * @returns The SQL list `'a', 'b', …`.
 */
function sqlList(values: readonly string[]): SQL {
	return sql.raw(values.map((value) => `'${value}'`).join(', '));
}

/** Why an invitation link exists: the first setup, or a setup again after an admin reset. */
export const INVITATION_PURPOSES = ['invite', 'reset'] as const;
export type InvitationPurpose = (typeof INVITATION_PURPOSES)[number];

/** The only source of a person's roles. */
export const userRoles = pgTable(
	'user_roles',
	{
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id),
		role: text('role', { enum: ROLES }).notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		primaryKey({ columns: [table.userId, table.role] }),
		check('user_roles_role_check', sql`${table.role} in (${sqlList(ROLES)})`),
	],
);

/** An invitation link. Only the SHA-256 hash of its token is stored. */
export const invitations = pgTable(
	'invitations',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id),
		purpose: text('purpose', { enum: INVITATION_PURPOSES }).notNull(),
		tokenHash: text('token_hash').notNull().unique(),
		// Null only for the first admin, whom nobody invited.
		createdBy: uuid('created_by').references(() => users.id),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		usedAt: timestamp('used_at', { withTimezone: true }),
		revokedAt: timestamp('revoked_at', { withTimezone: true }),
	},
	(table) => [
		index('invitations_user_id_idx').on(table.userId),
		check('invitations_purpose_check', sql`${table.purpose} in (${sqlList(INVITATION_PURPOSES)})`),
	],
);
