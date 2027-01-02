import { addDays, type WeeklyLog } from '@wegweiser/shared';
import { type SQL, and, asc, eq, gt, inArray, isNull } from 'drizzle-orm';

import { groupBy } from '#/common/group-by';
import type { Db } from '#/db/client';
import { maintenanceWeekPeriods, maintenanceWeeks } from '#/db/schema';

const DAYS_PER_WEEK = 7;

/** The columns of a week that the answers show. */
type WeekRow = Pick<
	typeof maintenanceWeeks.$inferSelect,
	'confirmationId' | 'note' | 'reason' | 'result' | 'state' | 'week'
>;

/** The data access of the weeks of weekly entries. Every id must be a UUID. */
interface MaintenanceWeeksRepository {
	/**
	 * @returns The periods and the marks of each of these entries, oldest first. Every one of them is
	 *   in the map.
	 */
	readonly logsOf: (entryIds: readonly string[]) => Promise<Map<string, WeeklyLog>>;
	/** @returns Whether a week of the entry is confirmed or dropped. */
	readonly hasMarks: (entryId: string) => Promise<boolean>;
	/** The database refuses a second open period of an entry. */
	readonly openPeriod: (entryId: string, fromWeek: string) => Promise<void>;
	/**
	 * Closes the open period with the week before this one, and removes it when no week is left of it.
	 */
	readonly closePeriod: (entryId: string, beforeWeek: string) => Promise<void>;
}

/**
 * @param db - The database, or a transaction.
 * @param entryIds - The entries.
 * @returns Their logs, as `logsOf`.
 */
async function listLogs(db: Db, entryIds: readonly string[]): Promise<Map<string, WeeklyLog>> {
	if (entryIds.length === 0) return new Map();
	const periods = await db
		.select()
		.from(maintenanceWeekPeriods)
		.where(inArray(maintenanceWeekPeriods.entryId, [...entryIds]))
		.orderBy(asc(maintenanceWeekPeriods.fromWeek));
	const marks = await db
		.select()
		.from(maintenanceWeeks)
		.where(inArray(maintenanceWeeks.entryId, [...entryIds]))
		.orderBy(asc(maintenanceWeeks.week));
	const periodsBy = groupBy(periods, ({ entryId }: Readonly<{ entryId: string }>) => entryId);
	const marksBy = groupBy(marks, ({ entryId }: Readonly<{ entryId: string }>) => entryId);
	return new Map(
		entryIds.map((entryId) => [
			entryId,
			{
				marks: (marksBy.get(entryId) ?? []).map(
					({ confirmationId, note, reason, result, state, week }: Readonly<WeekRow>) => ({
						confirmationId,
						note,
						reason,
						result,
						state,
						week,
					}),
				),
				periods: (periodsBy.get(entryId) ?? []).map(({ fromWeek, toWeek }) => ({
					from: fromWeek,
					to: toWeek,
				})),
			},
		]),
	);
}

/**
 * @param entryId - An entry.
 * @returns The condition for its open period.
 */
function openOf(entryId: string): SQL | undefined {
	return and(eq(maintenanceWeekPeriods.entryId, entryId), isNull(maintenanceWeekPeriods.toWeek));
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createMaintenanceWeeksRepository(db: Db): MaintenanceWeeksRepository {
	return {
		async closePeriod(entryId, beforeWeek) {
			const last = addDays(beforeWeek, -DAYS_PER_WEEK);
			await db
				.delete(maintenanceWeekPeriods)
				.where(and(openOf(entryId), gt(maintenanceWeekPeriods.fromWeek, last)));
			await db.update(maintenanceWeekPeriods).set({ toWeek: last }).where(openOf(entryId));
		},

		async hasMarks(entryId) {
			const rows = await db
				.select({ week: maintenanceWeeks.week })
				.from(maintenanceWeeks)
				.where(eq(maintenanceWeeks.entryId, entryId))
				.limit(1);
			return rows.length > 0;
		},

		async logsOf(entryIds) {
			return listLogs(db, entryIds);
		},

		async openPeriod(entryId, fromWeek) {
			await db.insert(maintenanceWeekPeriods).values({ entryId, fromWeek });
		},
	};
}

export type { MaintenanceWeeksRepository };
export { createMaintenanceWeeksRepository };
