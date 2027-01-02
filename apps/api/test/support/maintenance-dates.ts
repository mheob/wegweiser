/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import type { Execution, MaintenanceDate, MaintenanceDetail, Outage } from '@wegweiser/shared';

import { type Changes, type Setup, change, create, read } from '#test/maintenance';

/** In the middle of October: March is late, June and September have passed. */
const OCTOBER = '2027-10-15T09:00:00.000Z';
const APRIL = '2027-04-10T09:00:00.000Z';

const EXECUTION = {
	doneOn: '2027-01-08',
	note: null,
	participants: null,
	reportSeen: false,
	result: 'no_findings',
} satisfies Execution;

const OUTAGE = {
	from: { date: '2027-03-20', time: '08:00' },
	text: 'Aufzug 1 steht still',
	until: { date: '2027-03-21', time: null },
} satisfies Outage;

const APPOINTMENT = { date: '2027-03-20', time: '09:30' };

/** The last part of a route of a date, and its body. */
type Edit = [string, object];

/**
 * @param setup - The app.
 * @param changes - What differs from the quarterly inspection due on 31 March 2027.
 * @returns The new entry and its open date.
 */
async function createWithDate(
	setup: Setup,
	changes: Changes = {},
): Promise<{ dateId: string; id: string }> {
	const id = await create(setup, changes);
	const { dates } = await read(setup, id);
	return { dateId: dates[0].id, id };
}

/**
 * @param entry - An entry.
 * @param due - The due date of one of its dates.
 * @returns That date.
 * @throws {Error} When there is none.
 */
function dateOf(entry: Pick<MaintenanceDetail, 'dates'>, due: string): MaintenanceDate {
	const found = entry.dates.find((date) => date.due === due);
	if (found === undefined) throw new Error(`No date is due on ${due}`);
	return found;
}

/**
 * @param entry - An entry.
 * @returns The kinds of its history, newest first.
 */
function kindsOf(entry: Pick<MaintenanceDetail, 'history'>): string[] {
	return entry.history.map(({ kind }) => kind);
}

/**
 * The example of the spec: the quarterly inspection of March, done on 15 October.
 *
 * @param setup - The app.
 * @param changes - What differs in the request.
 * @returns The entry and the closed date.
 */
async function doneInOctober(
	setup: Setup,
	changes: object = {},
): Promise<{ dateId: string; entry: MaintenanceDetail; id: string }> {
	const { dateId, id } = await createWithDate(setup);
	setup.setTime(OCTOBER);
	const entry = await change(setup, ['post', `/dates/${dateId}/done`], {
		...EXECUTION,
		doneOn: '2027-10-15',
		next: '2027-12-31',
		revision: 1,
		...changes,
	});
	return { dateId, entry, id };
}

export type { Edit };
export {
	APPOINTMENT,
	APRIL,
	createWithDate,
	dateOf,
	doneInOctober,
	EXECUTION,
	kindsOf,
	OCTOBER,
	OUTAGE,
};
