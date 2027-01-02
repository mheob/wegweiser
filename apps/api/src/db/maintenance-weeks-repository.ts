import { addDays, type PersonRef, type WeeklyLog } from '@wegweiser/shared';
import { type SQL, and, asc, eq, gt, inArray, isNull, notExists } from 'drizzle-orm';

import { groupBy } from '#/common/group-by';
import type { Db } from '#/db/client';
import { PERSON_COLUMNS, type PersonRow, personRef } from '#/db/projects-repository';
import {
	maintenanceConfirmations,
	maintenanceWeekPeriods,
	maintenanceWeeks,
	users,
} from '#/db/schema';

const DAYS_PER_WEEK = 7;

/** The columns of a week that the answers show. */
type WeekRow = Pick<
	typeof maintenanceWeeks.$inferSelect,
	'confirmationId' | 'note' | 'reason' | 'result' | 'state' | 'week'
>;

/** Weeks confirmed in one step. */
interface ConfirmationRecord {
	readonly id: string;
	readonly createdAt: Readonly<Date>;
	readonly createdBy: PersonRef;
}

/** A week to confirm or to drop, as the table's checks want it. */
type NewMark = Readonly<Omit<typeof maintenanceWeeks.$inferInsert, 'markedAt'>> & {
	readonly markedAt: Readonly<Date>;
};

/** Who confirms weeks of an entry, and when. */
interface NewConfirmation {
	readonly entryId: string;
	readonly createdBy: string;
	readonly createdAt: Readonly<Date>;
}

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
	/** Marks at least one week. The database refuses a week that has a mark. */
	readonly addMarks: (marks: readonly NewMark[]) => Promise<void>;
	readonly removeMarks: (entryId: string, weeks: readonly string[]) => Promise<void>;
	/** @returns The confirmations of the entry, oldest first. */
	readonly confirmations: (entryId: string) => Promise<ConfirmationRecord[]>;
	/** @returns The entry of the confirmation, or `null` when there is no such confirmation. */
	readonly entryOfConfirmation: (confirmationId: string) => Promise<string | null>;
	/** @returns The new confirmation's id. */
	readonly addConfirmation: (confirmation: NewConfirmation) => Promise<string>;
	/** @returns The ids of the confirmations of the entry that no week names any more. */
	readonly emptyConfirmations: (entryId: string) => Promise<string[]>;
	/** Removes confirmations without weeks. The rows of their files go with them. */
	readonly removeConfirmations: (confirmationIds: readonly string[]) => Promise<void>;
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
 * @param db - The database, or a transaction.
 * @param entryId - The entry.
 * @returns Its confirmations, oldest first.
 */
async function listConfirmations(db: Db, entryId: string): Promise<ConfirmationRecord[]> {
	const rows = await db
		.select({
			...PERSON_COLUMNS,
			confirmationId: maintenanceConfirmations.id,
			createdAt: maintenanceConfirmations.createdAt,
		})
		.from(maintenanceConfirmations)
		.innerJoin(users, eq(users.id, maintenanceConfirmations.createdBy))
		.where(eq(maintenanceConfirmations.entryId, entryId))
		.orderBy(asc(maintenanceConfirmations.createdAt), asc(maintenanceConfirmations.id));
	return rows.map(
		(row: PersonRow & { readonly confirmationId: string; readonly createdAt: Readonly<Date> }) => ({
			createdAt: row.createdAt,
			createdBy: personRef(row),
			id: row.confirmationId,
		}),
	);
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createMaintenanceWeeksRepository(db: Db): MaintenanceWeeksRepository {
	return {
		async addConfirmation({ createdAt, createdBy, entryId }) {
			const [{ id }] = await db
				.insert(maintenanceConfirmations)
				.values({ createdAt: new Date(createdAt), createdBy, entryId })
				.returning({ id: maintenanceConfirmations.id });
			return id;
		},

		async addMarks(marks) {
			await db
				.insert(maintenanceWeeks)
				.values(marks.map((mark) => ({ ...mark, markedAt: new Date(mark.markedAt) })));
		},

		async closePeriod(entryId, beforeWeek) {
			const last = addDays(beforeWeek, -DAYS_PER_WEEK);
			await db
				.delete(maintenanceWeekPeriods)
				.where(and(openOf(entryId), gt(maintenanceWeekPeriods.fromWeek, last)));
			await db.update(maintenanceWeekPeriods).set({ toWeek: last }).where(openOf(entryId));
		},

		async confirmations(entryId) {
			return listConfirmations(db, entryId);
		},

		async emptyConfirmations(entryId) {
			const weeks = db
				.select({ week: maintenanceWeeks.week })
				.from(maintenanceWeeks)
				.where(eq(maintenanceWeeks.confirmationId, maintenanceConfirmations.id));
			const rows = await db
				.select({ id: maintenanceConfirmations.id })
				.from(maintenanceConfirmations)
				.where(and(eq(maintenanceConfirmations.entryId, entryId), notExists(weeks)));
			return rows.map(({ id }: Readonly<{ id: string }>) => id);
		},

		async entryOfConfirmation(confirmationId) {
			const rows = await db
				.select({ entryId: maintenanceConfirmations.entryId })
				.from(maintenanceConfirmations)
				.where(eq(maintenanceConfirmations.id, confirmationId));
			return rows.at(0)?.entryId ?? null;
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

		async removeConfirmations(confirmationIds) {
			await db
				.delete(maintenanceConfirmations)
				.where(inArray(maintenanceConfirmations.id, [...confirmationIds]));
		},

		async removeMarks(entryId, weeks) {
			await db
				.delete(maintenanceWeeks)
				.where(
					and(eq(maintenanceWeeks.entryId, entryId), inArray(maintenanceWeeks.week, [...weeks])),
				);
		},
	};
}

export type { MaintenanceWeeksRepository, NewMark };
export { createMaintenanceWeeksRepository };
