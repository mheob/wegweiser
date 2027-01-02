import { HttpStatus } from '@nestjs/common';
import { type Continuation, continueRhythm } from '@wegweiser/shared';

import { ApiCodeException } from '#/common/api-error';
import type { Db } from '#/db/client';
import {
	type DateRecord,
	type EntryRecord,
	type MaintenanceRepository,
	createMaintenanceRepository,
} from '#/db/maintenance-repository';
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

/** @returns The refusal of a change that is based on an older state. */
function changedMeanwhile(): ApiCodeException {
	return new ApiCodeException(HttpStatus.CONFLICT, 'maintenance_changed');
}

/**
 * Runs a change in a transaction that locks the entry first, and raises its revision.
 *
 * A change may then lock one provider (`lockForChoice`). The two cannot wait for each other: the
 * routes of the providers lock providers only, and read the entries without a lock. Deleting a
 * provider locks the entries that name it through the foreign key, but it gets there only when none
 * does, and none can be added while it holds the provider.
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
	return createMaintenanceRepository(db).transaction(async (repository, tx) => {
		const entry = await repository.lock(base.entryId);
		if (entry === null) throw notFound();
		if (entry.revision !== base.revision) throw changedMeanwhile();
		await repository.raiseRevision(entry.id);
		return fn({ entry, repository, tx });
	});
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
		// A new interval starts at the date as it was moved. Its original day, when later, would hide the
		// dates of the new rhythm up to then.
		due: entry.rhythmStart === date.due ? date.due : date.originalDue,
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

export type { EntryChange };
export { changedMeanwhile, changeEntry, closeDate, notFound };
