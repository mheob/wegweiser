import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { maintenanceEntries, maintenanceEvents, maintenanceReminders } from '#/db/schema';

/** A reminder, as it is remembered. */
type ReminderRecord = Readonly<
	Pick<typeof maintenanceReminders.$inferSelect, 'entryId' | 'key' | 'kind'>
>;

/** The data access of the reminders of the maintenance. Every id must be a UUID. */
interface MaintenanceRemindersRepository {
	/**
	 * Remembers reminders, so that no other run creates them. Only inside the transaction that writes
	 * their notifications. Two runs at once wait for each other here, and so does the deletion of an
	 * entry.
	 *
	 * @returns Those that are new and whose entry still exists.
	 */
	readonly claim: (
		reminders: readonly ReminderRecord[],
		now: Readonly<Date>,
	) => Promise<ReminderRecord[]>;
	/** @returns The dates of these entries that were added as past executions. */
	readonly pastDateIds: (entryIds: readonly string[]) => Promise<Set<string>>;
}

/**
 * @param reminder - A reminder.
 * @returns It as text, to sort and to compare by.
 */
function reminderId(reminder: ReminderRecord): string {
	const { entryId, key, kind } = reminder;
	return `${entryId} ${kind} ${key}`;
}

/**
 * @param db - A transaction.
 * @returns The repository.
 */
function createMaintenanceRemindersRepository(db: Db): MaintenanceRemindersRepository {
	return {
		async claim(reminders, now) {
			if (reminders.length === 0) return [];
			const entryIds = [...new Set(reminders.map(({ entryId }: ReminderRecord) => entryId))];
			// An entry deleted since it was read would fail the foreign key, and with it every reminder.
			const entries = await db
				.select({ id: maintenanceEntries.id })
				.from(maintenanceEntries)
				.where(inArray(maintenanceEntries.id, entryIds))
				.orderBy(asc(maintenanceEntries.id))
				.for('key share');
			const existing = new Set(entries.map(({ id }: Readonly<{ id: string }>) => id));
			const rows = reminders
				.filter(({ entryId }: ReminderRecord) => existing.has(entryId))
				// Always in the same order, so that two runs cannot block each other.
				.toSorted((a: ReminderRecord, b: ReminderRecord) =>
					reminderId(a).localeCompare(reminderId(b)),
				)
				.map(({ entryId, key, kind }: ReminderRecord) => ({
					createdAt: new Date(now),
					entryId,
					key,
					kind,
				}));
			if (rows.length === 0) return [];
			return db.insert(maintenanceReminders).values(rows).onConflictDoNothing().returning({
				entryId: maintenanceReminders.entryId,
				key: maintenanceReminders.key,
				kind: maintenanceReminders.kind,
			});
		},

		async pastDateIds(entryIds) {
			if (entryIds.length === 0) return new Set();
			const rows = await db
				.select({ dateId: maintenanceEvents.dateId })
				.from(maintenanceEvents)
				.where(
					and(
						inArray(maintenanceEvents.entryId, [...entryIds]),
						eq(maintenanceEvents.kind, 'past'),
						isNotNull(maintenanceEvents.dateId),
					),
				);
			return new Set(
				rows.flatMap(({ dateId }: Readonly<{ dateId: string | null }>) => dateId ?? []),
			);
		},
	};
}

export type { ReminderRecord };
export { createMaintenanceRemindersRepository, reminderId };
