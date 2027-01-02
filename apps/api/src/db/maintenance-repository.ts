import { APP_PERMISSION_ROLES, type MaintenanceEventKind, type PersonRef } from '@wegweiser/shared';
import { type SQL, and, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { type PgColumn, alias } from 'drizzle-orm/pg-core';

import type { Db } from '#/db/client';
import { PERSON_COLUMNS, type PersonRow, personRef } from '#/db/projects-repository';
import {
	maintenanceDates,
	maintenanceEntries,
	maintenanceEvents,
	maintenanceResponsible,
	userRoles,
	users,
} from '#/db/schema';

/** The roles of those who can be responsible: the same people who may see the area. */
const RESPONSIBLE_ROLES = [...APP_PERMISSION_ROLES['maintenance.manage']];

/** The revision after a change, counted by the database. */
const NEXT_ENTRY_REVISION = sql`${maintenanceEntries.revision} + 1`;

/** An entry, as stored. */
interface EntryRecord extends Readonly<
	Omit<typeof maintenanceEntries.$inferSelect, 'createdAt' | 'endedAt'>
> {
	readonly createdAt: Readonly<Date>;
	/** Null while the entry is in use. */
	readonly endedAt: Readonly<Date> | null;
}

/** A due date of an entry, as stored: its times are `HH:MM:SS`. */
interface DateRecord extends Readonly<
	Omit<typeof maintenanceDates.$inferSelect, 'closedAt' | 'reportSeenAt'>
> {
	readonly closedAt: Readonly<Date> | null;
	readonly reportSeenAt: Readonly<Date> | null;
}

/** What is stored of an entry besides its id, revision and end. */
type NewEntry = Omit<EntryRecord, 'endedAt' | 'id' | 'revision'>;
/** The columns of an entry that change; only those given do. */
type EntryChanges = Partial<Omit<EntryRecord, 'createdAt' | 'createdBy' | 'id' | 'revision'>>;
/** The columns of a date that change; only those given do. */
type DateChanges = Partial<Omit<DateRecord, 'entryId' | 'id'>>;
/** A new date; what is not given is null. */
type NewDate = DateChanges & Pick<DateRecord, 'due' | 'entryId' | 'originalDue' | 'state'>;

/** What an event stores beyond its kind, never a text a person wrote. */
interface MaintenanceEventData {
	/** The due date of the date the event is about, after the change. */
	readonly due?: string;
	/** The names of the changed fields. */
	readonly fields?: readonly string[];
	/** When a date is closed: the start of the rhythm before, which reopening the date restores. */
	readonly rhythmStart?: string;
	/** The id of the file of a `file_…` event. */
	readonly file?: string;
	/** The Mondays of the weeks of a `weeks_…` event, oldest first. */
	readonly weeks?: readonly string[];
}

interface NewMaintenanceEvent {
	readonly entryId: string;
	/** The date it is about; none for one of the entry itself. */
	readonly dateId?: string;
	readonly actorId: string;
	readonly kind: MaintenanceEventKind;
	readonly data?: MaintenanceEventData;
	readonly occurredAt: Readonly<Date>;
}

interface MaintenanceEventRecord {
	readonly id: string;
	readonly actor: PersonRef;
	/** The date it is about, which may be gone; null for one of the entry itself. */
	readonly dateId: string | null;
	readonly kind: MaintenanceEventKind;
	readonly data: MaintenanceEventData;
	readonly occurredAt: Readonly<Date>;
}

/** A person who is responsible for an entry. */
interface ResponsibleRecord {
	readonly entryId: string;
	readonly person: PersonRef;
}

/** The data access of the maintenance. Every id must be a UUID. */
interface MaintenanceRepository {
	/**
	 * Runs `fn` in one transaction, with a repository and the database of that transaction.
	 *
	 * @returns What `fn` returns, after the commit.
	 */
	readonly transaction: <T>(
		fn: (repository: MaintenanceRepository, tx: Db) => Promise<T>,
	) => Promise<T>;
	/** @returns Every entry, or those of `entryIds` that exist, ended ones too, unsorted. */
	readonly entries: (entryIds?: readonly string[]) => Promise<EntryRecord[]>;
	/** @returns The entry, or `null`. */
	readonly findEntry: (entryId: string) => Promise<EntryRecord | null>;
	/**
	 * Makes other transactions that lock the same entry wait until this one ends. Only inside
	 * `transaction`, and before the lock of a provider.
	 *
	 * @returns The entry, or `null` when there is none.
	 */
	readonly lock: (entryId: string) => Promise<EntryRecord | null>;
	/** @returns The new entry's id. */
	readonly create: (entry: NewEntry) => Promise<string>;
	/** Changes at least one column. */
	readonly update: (entryId: string, changes: EntryChanges) => Promise<void>;
	readonly raiseRevision: (entryId: string) => Promise<void>;
	/** Its dates, weeks, responsible people and events go with it. */
	readonly remove: (entryId: string) => Promise<void>;
	/** @returns The active people who can be made responsible, unsorted. */
	readonly people: () => Promise<PersonRef[]>;
	/**
	 * @returns Who is responsible for these entries, unsorted, without those who have lost the role
	 *   since. A deactivated person who still has it is among them.
	 */
	readonly responsible: (entryIds: readonly string[]) => Promise<ResponsibleRecord[]>;
	/**
	 * Replaces those whom `responsible` answers. Someone who has lost the role stays, and is back with
	 * it. Only inside `transaction`.
	 */
	readonly replaceResponsible: (entryId: string, userIds: readonly string[]) => Promise<void>;
	/** @returns All dates of the entry, newest first. */
	readonly dates: (entryId: string) => Promise<DateRecord[]>;
	/**
	 * @returns Of every entry, or of those of `entryIds`, the open date, those done whose expected
	 *   report nobody has seen, and the last one done, newest first.
	 */
	readonly listedDates: (entryIds?: readonly string[]) => Promise<DateRecord[]>;
	/** @returns The open date of the entry, or `null` once it has ended. */
	readonly openDate: (entryId: string) => Promise<DateRecord | null>;
	/** @returns The date, or `null`. */
	readonly findDate: (dateId: string) => Promise<DateRecord | null>;
	readonly hasClosedDate: (entryId: string) => Promise<boolean>;
	/**
	 * Adds any number of dates. The database refuses a second open one of an entry.
	 *
	 * @returns Their ids, in the same order.
	 */
	readonly addDates: (dates: readonly NewDate[]) => Promise<string[]>;
	/** Changes at least one column. */
	readonly updateDate: (dateId: string, changes: DateChanges) => Promise<void>;
	readonly removeDate: (dateId: string) => Promise<void>;
	/** Removes the dates that the closing of this one created: the next one and the skipped ones. */
	readonly removeCreatedDates: (dateId: string) => Promise<void>;
	/** @returns The history of the entry, newest first. */
	readonly events: (entryId: string) => Promise<MaintenanceEventRecord[]>;
	readonly recordEvent: (event: NewMaintenanceEvent) => Promise<void>;
}

// An open date comes before one done on the same due date: `desc` puts null first.
const NEWEST_FIRST = [
	desc(maintenanceDates.due),
	desc(maintenanceDates.doneOn),
	desc(maintenanceDates.closedAt),
	desc(maintenanceDates.id),
];

/**
 * @param db - The database, or a transaction.
 * @param person - A column with the id of a person.
 * @returns The condition that the person has the role.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's column, a class
function hasRole(db: Db, person: PgColumn): SQL {
	const withRole = db
		.select({ userId: userRoles.userId })
		.from(userRoles)
		.where(inArray(userRoles.role, RESPONSIBLE_ROLES));
	return inArray(person, withRole);
}

/**
 * @param db - The database, or a transaction.
 * @param entryIds - The entries.
 * @returns Who is responsible for them and has the role.
 */
async function listResponsible(db: Db, entryIds: readonly string[]): Promise<ResponsibleRecord[]> {
	const rows = await db
		.select({ ...PERSON_COLUMNS, entryId: maintenanceResponsible.entryId })
		.from(maintenanceResponsible)
		.innerJoin(users, eq(users.id, maintenanceResponsible.userId))
		.where(and(inArray(maintenanceResponsible.entryId, [...entryIds]), hasRole(db, users.id)));
	return rows.map((row: PersonRow & { readonly entryId: string }) => ({
		entryId: row.entryId,
		person: personRef(row),
	}));
}

/**
 * @param db - The database.
 * @param entryIds - Only these entries. Default: all.
 * @returns The dates the list needs, as `listedDates`.
 */
async function listListedDates(db: Db, entryIds?: readonly string[]): Promise<DateRecord[]> {
	const other = alias(maintenanceDates, 'other');
	const lastDone = db
		.select({ id: other.id })
		.from(other)
		.where(and(eq(other.entryId, maintenanceDates.entryId), eq(other.state, 'done')))
		.orderBy(desc(other.doneOn), desc(other.closedAt), desc(other.id))
		.limit(1);
	const expectingReport = db
		.select({ id: maintenanceEntries.id })
		.from(maintenanceEntries)
		.where(eq(maintenanceEntries.reportExpected, true));
	const isLastDone = inArray(maintenanceDates.id, lastDone);
	const isOpen = eq(maintenanceDates.state, 'open');
	const isReportMissing = and(
		eq(maintenanceDates.state, 'done'),
		isNull(maintenanceDates.reportSeenAt),
		inArray(maintenanceDates.entryId, expectingReport),
	);
	return db
		.select()
		.from(maintenanceDates)
		.where(
			and(
				entryIds && inArray(maintenanceDates.entryId, [...entryIds]),
				or(isOpen, isReportMissing, isLastDone),
			),
		)
		.orderBy(...NEWEST_FIRST);
}

/**
 * @param db - The database, or a transaction.
 * @param entryId - The entry.
 * @returns Its history, newest first.
 */
async function listEvents(db: Db, entryId: string): Promise<MaintenanceEventRecord[]> {
	const rows = await db
		.select({
			...PERSON_COLUMNS,
			data: maintenanceEvents.data,
			dateId: maintenanceEvents.dateId,
			eventId: maintenanceEvents.id,
			kind: maintenanceEvents.kind,
			occurredAt: maintenanceEvents.occurredAt,
		})
		.from(maintenanceEvents)
		.innerJoin(users, eq(users.id, maintenanceEvents.actorId))
		.where(eq(maintenanceEvents.entryId, entryId))
		.orderBy(desc(maintenanceEvents.id));
	return rows.map(
		(
			row: PersonRow & {
				readonly data: unknown;
				readonly dateId: string | null;
				readonly eventId: bigint;
				readonly kind: MaintenanceEventKind;
				readonly occurredAt: Readonly<Date>;
			},
		) => ({
			actor: personRef(row),
			// `recordEvent` is the only writer of `data`.
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
			data: row.data as MaintenanceEventData,
			dateId: row.dateId,
			id: String(row.eventId),
			kind: row.kind,
			occurredAt: row.occurredAt,
		}),
	);
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createMaintenanceRepository(db: Db): MaintenanceRepository {
	return {
		async addDates(dates) {
			// Drizzle refuses an insert without rows.
			if (dates.length === 0) return [];
			const added = await db
				.insert(maintenanceDates)
				.values([...dates])
				.returning({ id: maintenanceDates.id });
			return added.map(({ id }: Readonly<{ id: string }>) => id);
		},

		async create(entry) {
			const [{ id }] = await db
				.insert(maintenanceEntries)
				.values(entry)
				.returning({ id: maintenanceEntries.id });
			return id;
		},

		async dates(entryId) {
			return db
				.select()
				.from(maintenanceDates)
				.where(eq(maintenanceDates.entryId, entryId))
				.orderBy(...NEWEST_FIRST);
		},

		async entries(entryIds) {
			return db
				.select()
				.from(maintenanceEntries)
				.where(entryIds && inArray(maintenanceEntries.id, [...entryIds]));
		},

		async events(entryId) {
			return listEvents(db, entryId);
		},

		async findDate(dateId) {
			const rows = await db.select().from(maintenanceDates).where(eq(maintenanceDates.id, dateId));
			return rows.at(0) ?? null;
		},

		async findEntry(entryId) {
			const rows = await db
				.select()
				.from(maintenanceEntries)
				.where(eq(maintenanceEntries.id, entryId));
			return rows.at(0) ?? null;
		},

		async hasClosedDate(entryId) {
			const rows = await db
				.select({ id: maintenanceDates.id })
				.from(maintenanceDates)
				.where(and(eq(maintenanceDates.entryId, entryId), ne(maintenanceDates.state, 'open')))
				.limit(1);
			return rows.length > 0;
		},

		async listedDates(entryIds) {
			return listListedDates(db, entryIds);
		},

		async lock(entryId) {
			const rows = await db
				.select()
				.from(maintenanceEntries)
				.where(eq(maintenanceEntries.id, entryId))
				.for('update');
			return rows.at(0) ?? null;
		},

		async openDate(entryId) {
			const rows = await db
				.select()
				.from(maintenanceDates)
				.where(and(eq(maintenanceDates.entryId, entryId), eq(maintenanceDates.state, 'open')));
			return rows.at(0) ?? null;
		},

		async people() {
			const rows = await db
				.selectDistinct(PERSON_COLUMNS)
				.from(users)
				.innerJoin(userRoles, eq(userRoles.userId, users.id))
				.where(
					and(
						inArray(userRoles.role, RESPONSIBLE_ROLES),
						isNull(users.deactivatedAt),
						isNull(users.anonymizedAt),
					),
				);
			return rows.map((row: PersonRow) => personRef(row));
		},

		async raiseRevision(entryId) {
			await db
				.update(maintenanceEntries)
				.set({ revision: NEXT_ENTRY_REVISION })
				.where(eq(maintenanceEntries.id, entryId));
		},

		async recordEvent(event) {
			await db.insert(maintenanceEvents).values(event);
		},

		async remove(entryId) {
			await db.delete(maintenanceEntries).where(eq(maintenanceEntries.id, entryId));
		},

		async removeCreatedDates(dateId) {
			await db.delete(maintenanceDates).where(eq(maintenanceDates.createdByDateId, dateId));
		},

		async removeDate(dateId) {
			await db.delete(maintenanceDates).where(eq(maintenanceDates.id, dateId));
		},

		async replaceResponsible(entryId, userIds) {
			await db
				.delete(maintenanceResponsible)
				.where(
					and(
						eq(maintenanceResponsible.entryId, entryId),
						hasRole(db, maintenanceResponsible.userId),
					),
				);
			const rows = userIds.map((userId) => ({ entryId, userId }));
			if (rows.length === 0) return;
			// Someone who stays may have lost the role at this moment, and so still has a row.
			await db.insert(maintenanceResponsible).values(rows).onConflictDoNothing();
		},

		async responsible(entryIds) {
			return listResponsible(db, entryIds);
		},

		async transaction(fn) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
			return db.transaction(async (tx) => fn(createMaintenanceRepository(tx), tx));
		},

		async update(entryId, changes) {
			await db.update(maintenanceEntries).set(changes).where(eq(maintenanceEntries.id, entryId));
		},

		async updateDate(dateId, changes) {
			await db.update(maintenanceDates).set(changes).where(eq(maintenanceDates.id, dateId));
		},
	};
}

export type {
	DateChanges,
	DateRecord,
	EntryRecord,
	MaintenanceEventRecord,
	MaintenanceRepository,
	ResponsibleRecord,
};
export { createMaintenanceRepository, NEXT_ENTRY_REVISION };
