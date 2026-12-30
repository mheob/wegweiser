import { Inject, Injectable, Logger } from '@nestjs/common';

import { CLOCK, type Clock } from '#/common/clock';
import { logError } from '#/common/error-log';
import { DB, type Db } from '#/db/client';
import { RETENTION_RULES } from '#/retention/retention-rules';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';
import { UsersService } from '#/users/users.service';

/** Deletes and anonymizes data whose period is over. */
@Injectable()
export class RetentionService {
	private readonly logger = new Logger(RetentionService.name);

	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(UsersService) private readonly users: UsersService,
		@Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
	) {}

	/**
	 * Runs every rule, one after the other. A rule that fails does not stop the others.
	 *
	 * @returns How many rows or files each rule deleted or changed, by its name.
	 * @throws {Error} After all rules, when one of them failed.
	 */
	public async run(): Promise<Record<string, number>> {
		const context = {
			db: this.db,
			now: this.clock.now(),
			storage: this.storage,
			users: this.users,
		};
		const counts: Record<string, number> = {};
		const failed: string[] = [];
		for (const rule of RETENTION_RULES) {
			try {
				// oxlint-disable-next-line no-await-in-loop -- one after the other, gentle on the database
				counts[rule.name] = await rule.run(context);
			} catch (error) {
				logError(this.logger, `Retention rule ${rule.name} failed`, error);
				failed.push(rule.name);
			}
		}
		if (failed.length > 0) throw new Error(`Retention rules failed: ${failed.join(', ')}`);
		return counts;
	}
}
