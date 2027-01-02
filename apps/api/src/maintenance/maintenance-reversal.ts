import type { MaintenanceEventKind } from '@wegweiser/shared';

import type { DateRecord, EntryRecord, MaintenanceEventRecord } from '#/db/maintenance-repository';

// Which closing of a date can be taken back. The answers and the route `reopen` share the rule.

const CLOSING_KINDS: readonly MaintenanceEventKind[] = ['done', 'dropped'];
/** What gives an entry its open date, or takes it away. */
const TURNING_KINDS = new Set<MaintenanceEventKind>([
	...CLOSING_KINDS,
	'ended',
	'resumed',
	'reopened',
]);

/** A closing that can be taken back. */
interface ReversibleClosing {
	readonly dateId: string;
	/** The start of the rhythm before it. */
	readonly rhythmStart: string;
}

/**
 * @param dates - The dates of an entry in use.
 * @returns The date whose closing created the open one, or `null` when there is none, or when
 *   someone has planned the open one since.
 */
function creatorOfUntouched(dates: readonly DateRecord[]): string | null {
	const open = dates.find(({ state }) => state === 'open');
	if (open === undefined) return null;
	const { appointmentDate, due, originalDue, outageFromDate } = open;
	const isPlanned = appointmentDate !== null || outageFromDate !== null || due !== originalDue;
	return isPlanned ? null : open.createdByDateId;
}

/**
 * @param entry - An entry.
 * @param dates - All its dates.
 * @param events - Its history, newest first.
 * @returns The latest closing while nothing was built on it: the one that created the open date,
 *   or the one that ended the entry. `null` when there is none.
 */
function reversibleClosing(
	entry: Pick<EntryRecord, 'endedAt'>,
	dates: readonly DateRecord[],
	events: readonly MaintenanceEventRecord[],
): ReversibleClosing | null {
	const dateId =
		entry.endedAt === null
			? creatorOfUntouched(dates)
			: (events.find(({ kind }) => TURNING_KINDS.has(kind))?.dateId ?? null);
	// An entry ended by hand ends with an event of its own, which names no date.
	if (dateId === null) return null;
	const closing = events.find(
		(event) => event.dateId === dateId && CLOSING_KINDS.includes(event.kind),
	);
	const rhythmStart = closing?.data.rhythmStart;
	return rhythmStart === undefined ? null : { dateId, rhythmStart };
}

export { reversibleClosing };
