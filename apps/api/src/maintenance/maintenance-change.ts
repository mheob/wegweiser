import { HttpStatus } from '@nestjs/common';
import { type Continuation, continueRhythm, countedDue } from '@wegweiser/shared';

import { ApiCodeException } from '#/common/api-error';
import type { Db } from '#/db/client';
import {
	type DateRecord,
	type EntryRecord,
	type MaintenanceRepository,
	createMaintenanceRepository,
} from '#/db/maintenance-repository';
import { createMaintenanceWeeksRepository } from '#/db/maintenance-weeks-repository';
import { intervalOf } from '#/maintenance/maintenance-views';

// What every change of an entry, or of one of its dates, goes through.

/** What a change is based on. */
interface ChangeBase {
	readonly entryId: string;
	/** The revision the person saw. */
	readonly revision: number;
}

/** What a change works with. */
interface EntryChange {
	/** Of the transaction. */
	readonly repository: MaintenanceRepository;
	readonly tx: Db;
	/** The entry under the lock, as it was before the change. */
	readonly entry: EntryRecord;
}

/** @returns The answer for an entry that does not exist. */
function notFound(): ApiCodeException {
	return new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
}

/** @returns The refusal of what fits neither the entry nor the clock. */
function invalidRequest(): ApiCodeException {
	return new ApiCodeException(HttpStatus.BAD_REQUEST, 'invalid_request');
}

/** @returns The refusal of a change of something that is closed already, or not in the needed state. */
function dateClosed(): ApiCodeException {
	return new ApiCodeException(HttpStatus.CONFLICT, 'maintenance_date_closed');
}

/** @returns The refusal of a change that is based on an older state. */
function changedMeanwhile(): ApiCodeException {
	return new ApiCodeException(HttpStatus.CONFLICT, 'maintenance_changed');
}

/**
 * Runs something in a transaction that locks the entry first.
 *
 * It may then lock one provider (`lockForChoice`). The two cannot wait for each other: the routes of
 * the providers lock providers only, and read the entries without a lock. Deleting a provider locks
 * the entries that name it through the foreign key, but it gets there only when none does, and none
 * can be added while it holds the provider.
 *
 * @param db - The database.
 * @param entryId - The entry.
 * @param fn - What to do.
 * @returns What `fn` returns, after the commit.
 * @throws {ApiCodeException} 404 `not_found`.
 */
// oxlint-disable-next-line max-params -- where, which entry and what
async function withLockedEntry<T>(
	db: Db,
	entryId: string,
	fn: (change: EntryChange) => Promise<T>,
): Promise<T> {
	return createMaintenanceRepository(db).transaction(async (repository, tx) => {
		const entry = await repository.lock(entryId);
		if (entry === null) throw notFound();
		return fn({ entry, repository, tx });
	});
}

/**
 * Checks the revision a change is based on, and raises it.
 *
 * @param change - The change, with the entry locked.
 * @param change.entry - The entry.
 * @param change.repository - The repository of the transaction.
 * @param revision - The revision the person saw.
 * @throws {ApiCodeException} 409 `maintenance_changed` for another one.
 */
async function claimRevision({ entry, repository }: EntryChange, revision: number): Promise<void> {
	if (entry.revision !== revision) throw changedMeanwhile();
	await repository.raiseRevision(entry.id);
}

/**
 * Runs a change of an entry, as `withLockedEntry`, and raises its revision.
 *
 * @param db - The database.
 * @param base - The entry and the revision the change is based on.
 * @param fn - The change.
 * @returns What `fn` returns, after the commit.
 * @throws {ApiCodeException} 404 `not_found`, 409 `maintenance_changed` for another revision.
 */
async function changeEntry<T>(
	db: Db,
	base: ChangeBase,
	fn: (change: EntryChange) => Promise<T>,
): Promise<T> {
	return withLockedEntry(db, base.entryId, async (change) => {
		await claimRevision(change, base.revision);
		return fn(change);
	});
}

/** What a change of one date works with. */
interface DateChange extends EntryChange {
	/** The date under the lock, as it was before the change. */
	readonly date: DateRecord;
}

/**
 * Runs something with one date, as `withLockedEntry` with its entry.
 *
 * @param db - The database.
 * @param dateId - The date.
 * @param fn - What to do.
 * @returns What `fn` returns, after the commit.
 * @throws {ApiCodeException} 404 `not_found`.
 */
// oxlint-disable-next-line max-params -- where, which date and what
async function withLockedDate<T>(
	db: Db,
	dateId: string,
	fn: (change: DateChange) => Promise<T>,
): Promise<T> {
	const found = await createMaintenanceRepository(db).findDate(dateId);
	if (found === null) throw notFound();
	return withLockedEntry(db, found.entryId, async (change) => {
		// Again under the lock: it may have changed since, or be gone.
		const date = await change.repository.findDate(dateId);
		if (date === null) throw notFound();
		return fn({ ...change, date });
	});
}

/**
 * Runs something with the weeks confirmed in one step, as `withLockedEntry` with their entry.
 *
 * @param db - The database.
 * @param confirmationId - The confirmation.
 * @param fn - What to do.
 * @returns What `fn` returns, after the commit.
 * @throws {ApiCodeException} 404 `not_found`.
 */
// oxlint-disable-next-line max-params -- where, which confirmation and what
async function withLockedConfirmation<T>(
	db: Db,
	confirmationId: string,
	fn: (change: EntryChange) => Promise<T>,
): Promise<T> {
	const entryId = await createMaintenanceWeeksRepository(db).entryOfConfirmation(confirmationId);
	if (entryId === null) throw notFound();
	return withLockedEntry(db, entryId, async (change) => {
		// Again under the lock: its last week may have been taken back since.
		const weeks = createMaintenanceWeeksRepository(change.tx);
		if ((await weeks.entryOfConfirmation(confirmationId)) === null) throw notFound();
		return fn(change);
	});
}

/**
 * Runs a change of one date, as `withLockedDate`, and raises the revision of its entry.
 *
 * @param db - The database.
 * @param base - The date and the revision of its entry the change is based on.
 * @param base.dateId - The date.
 * @param base.revision - The revision the person saw.
 * @param fn - The change.
 * @returns What `fn` returns, after the commit.
 * @throws {ApiCodeException} 404 `not_found`, 409 `maintenance_changed` for another revision.
 */
async function changeDate<T>(
	db: Db,
	{ dateId, revision }: { readonly dateId: string; readonly revision: number },
	fn: (change: DateChange) => Promise<T>,
): Promise<T> {
	return withLockedDate(db, dateId, async (change) => {
		await claimRevision(change, revision);
		return fn(change);
	});
}

/**
 * @param date - A date.
 * @param states - The states the action is made for.
 * @throws {ApiCodeException} 409 `maintenance_date_closed` for a date in another state.
 */
function requireState(date: DateRecord, states: readonly DateRecord['state'][]): void {
	if (!states.includes(date.state)) throw dateClosed();
}

/** How a date ends. */
type Outcome =
	| (Pick<DateRecord, 'note' | 'participants' | 'reportSeenAt' | 'reportSeenBy'> & {
			readonly state: 'done';
			readonly doneOn: string;
			readonly result: NonNullable<DateRecord['result']>;
	  })
	| { readonly state: 'dropped'; readonly dropReason: string }
	| { readonly state: 'not_done' };

interface Closing {
	/** The open date of the entry. */
	readonly date: DateRecord;
	readonly outcome: Outcome;
	/** The day up to which further dates of the rhythm count as passed. */
	readonly closedOn: string;
	readonly actorId: string;
	readonly now: Readonly<Date>;
}

/**
 * Closes the open date of an entry and logs the dates of the rhythm that have passed since as not
 * done. It adds no next date, does not end the entry and records no event.
 *
 * @param change - The change of the entry.
 * @param closing - The date and how it ends.
 * @returns What the rhythm says: the next date, and those that were logged as not done.
 */
async function closeDate(change: EntryChange, closing: Closing): Promise<Continuation> {
	const { entry, repository } = change;
	const { actorId, closedOn, date, now, outcome } = closing;
	const closed = { closedAt: now, closedBy: actorId };
	const continuation = continueRhythm({
		closedOn,
		due: countedDue(entry.rhythmStart, date),
		interval: intervalOf(entry),
		start: entry.rhythmStart,
	});
	await repository.updateDate(date.id, { ...outcome, ...closed });
	await repository.addDates(
		continuation.skipped.map((due) => ({
			...closed,
			createdByDateId: date.id,
			due,
			entryId: entry.id,
			originalDue: due,
			state: 'not_done',
		})),
	);
	return continuation;
}

export type { DateChange, EntryChange, Outcome };
export {
	changedMeanwhile,
	changeDate,
	changeEntry,
	closeDate,
	dateClosed,
	invalidRequest,
	notFound,
	requireState,
	withLockedConfirmation,
	withLockedDate,
};
