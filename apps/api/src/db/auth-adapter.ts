import { drizzleAdapter } from '@better-auth/drizzle-adapter';

import type { Db } from '#/db/client';
// Better Auth looks its tables up in the schema module by their export names.
// oxlint-disable-next-line import/no-namespace
import * as schema from '#/db/schema';

/**
 * Better Auth's database: its Drizzle adapter on the app's `Db`, in one transaction where Better Auth
 * writes several rows. Only `db/` imports the adapter, as with Drizzle itself.
 *
 * @param db - The app's database.
 * @returns The value of Better Auth's `database` option.
 */
export function createAuthDatabase(db: Db): ReturnType<typeof drizzleAdapter> {
	return drizzleAdapter(db, { provider: 'pg', schema, transaction: true, usePlural: true });
}
