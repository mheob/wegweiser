import { Inject, Injectable } from '@nestjs/common';

import { CLOCK, type Clock } from '#/common/clock';
import { DB, type Db } from '#/db/client';
import { RETENTION_RULES } from '#/retention/retention-rules';
import { UsersService } from '#/users/users.service';

/** Deletes and anonymizes data whose period is over. */
@Injectable()
export class RetentionService {
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(UsersService) private readonly users: UsersService,
	) {}

	/**
	 * Runs every rule, one after the other.
	 *
	 * @returns How many rows each rule deleted or changed, by its name.
	 */
	public async run(): Promise<Record<string, number>> {
		const context = { db: this.db, now: this.clock.now(), users: this.users };
		const counts: Record<string, number> = {};
		for (const rule of RETENTION_RULES) {
			// oxlint-disable-next-line no-await-in-loop -- one after the other, gentle on the database
			counts[rule.name] = await rule.run(context);
		}
		return counts;
	}
}
