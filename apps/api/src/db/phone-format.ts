/* oxlint-disable typescript/prefer-readonly-parameter-types -- Drizzle's database and tables */
import { toE123 } from '@wegweiser/shared';
import { and, eq, isNotNull } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { serviceProviderContacts, serviceProviders } from '#/db/schema';

/**
 * @param db - The database.
 * @param table - A table with phone numbers.
 * @returns How many of its numbers were rewritten.
 */
async function normalize(
	db: Db,
	table: typeof serviceProviderContacts | typeof serviceProviders,
): Promise<number> {
	const rows = await db
		.select({ id: table.id, phone: table.phone })
		.from(table)
		.where(isNotNull(table.phone));
	const changes = rows.flatMap(({ id, phone }: Readonly<{ id: string; phone: string | null }>) => {
		const written = phone === null ? null : toE123(phone);
		return phone === null || written === null || written === phone ? [] : [{ id, phone, written }];
	});
	const changed = await Promise.all(
		changes.map(async ({ id, phone, written }) =>
			db
				.update(table)
				.set({ phone: written })
				.where(and(eq(table.id, id), eq(table.phone, phone)))
				.returning({ id: table.id }),
		),
	);
	return changed.flat().length;
}

/**
 * Brings the stored phone numbers into the international notation of E.123, for those saved before
 * the API did. SQL cannot do it, so it runs with the migrations. A number without such a form stays
 * as it is; its provider asks for a correction the next time it is saved. It changes nothing on a
 * second run, and a number someone saves in the meantime stays theirs.
 *
 * @param db - The database.
 * @returns How many numbers were rewritten.
 */
async function normalizeStoredPhones(db: Db): Promise<number> {
	const companies = await normalize(db, serviceProviders);
	return companies + (await normalize(db, serviceProviderContacts));
}

export { normalizeStoredPhones };
