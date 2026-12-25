import { setTimeout as delay } from 'node:timers/promises';

import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

import { DB, type Db } from '#/db/client';

const rowSchema = z.object({ can_change: z.boolean() });
const resultSchema = z.object({ rows: z.tuple([rowSchema]) });

/** The role the running app connects as. The migration `runtime_role` creates it. */
export const APP_DB_ROLE = 'wegweiser_app';

/** Injection token for how long the start waits for the role check, in milliseconds. */
export const RUNTIME_ROLE_CHECK_TIMEOUT_MS = Symbol('RUNTIME_ROLE_CHECK_TIMEOUT_MS');

/**
 * @param db - The database.
 * @returns Whether the current role may update or delete rows of any append-only table, which are
 *   those with the trigger `append_only_row`.
 */
export async function canChangeAppendOnlyTables(db: Db): Promise<boolean> {
	const result = await db.execute(sql`
		select exists (
			select 1 from pg_trigger
			where tgname = 'append_only_row'
				and (
					has_table_privilege(current_user, tgrelid, 'UPDATE')
					or has_table_privilege(current_user, tgrelid, 'DELETE')
				)
		) as can_change
	`);
	return resultSchema.parse(result).rows[0].can_change;
}

/**
 * Refuses to start with a database role that could rewrite the history, for example when
 * `APP_DATABASE_URL` holds the owner's connection string by mistake. A database that does not answer
 * does not stop the start: `/api/health` reports it.
 */
@Injectable()
export class RuntimeRoleCheck implements OnApplicationBootstrap {
	private readonly logger = new Logger('RuntimeRoleCheck');

	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(RUNTIME_ROLE_CHECK_TIMEOUT_MS) private readonly timeoutMs: number,
	) {}

	/**
	 * @throws {Error} When the role can change append-only tables.
	 */
	public async onApplicationBootstrap(): Promise<void> {
		if ((await this.check()) === true) {
			throw new Error(
				`The app database role can change append-only tables. Point APP_DATABASE_URL at the role ${APP_DB_ROLE}.`,
			);
		}
	}

	/**
	 * @returns Whether the role can change append-only tables, or `null` when the database did not
	 *   say so in time.
	 */
	private async check(): Promise<boolean | null> {
		const timer = new AbortController();
		try {
			const answer = await Promise.race([
				canChangeAppendOnlyTables(this.db),
				delay(this.timeoutMs, null, { signal: timer.signal }),
			]);
			if (answer === null) this.warn();
			return answer;
		} catch {
			this.warn();
			return null;
		} finally {
			timer.abort();
		}
	}

	private warn(): void {
		this.logger.warn('Could not check the database role');
	}
}
