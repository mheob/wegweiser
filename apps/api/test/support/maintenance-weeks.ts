/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import { type Changes, type Setup, change, create } from '#test/maintenance';

/** A check every week since Monday, 2 November 2026. */
const WEEKLY: Changes = {
	due: '2026-11-04',
	interval: { count: 1, unit: 'week' },
	name: 'Sichtprüfung Treppenhaus',
	performer: 'house_staff',
};

/**
 * @param setup - The app.
 * @param changes - What differs from `WEEKLY`.
 * @returns The new entry's id.
 */
async function createWeekly(setup: Setup, changes: Changes = {}): Promise<string> {
	return create(setup, { ...WEEKLY, ...changes });
}

/**
 * @param week - The Monday of a week.
 * @returns It as it is confirmed without findings.
 */
function checked(week: string): { note: string | null; result: string; week: string } {
	return { note: null, result: 'no_findings', week };
}

/**
 * Confirms weeks without findings in one step.
 *
 * @param setup - The app.
 * @param entryId - The entry.
 * @param weeks - Their Mondays.
 * @param revision - The revision the change is based on.
 * @returns The id of the confirmation.
 * @throws {Error} When the answer names none.
 */
// oxlint-disable-next-line max-params -- where, which entry, what and the revision
async function confirmWeeks(
	setup: Setup,
	entryId: string,
	weeks: readonly string[],
	revision = 1,
): Promise<string> {
	const { confirmationId } = await change(setup, ['post', `/${entryId}/weeks/confirm`], {
		revision,
		weeks: weeks.map((week) => checked(week)),
	});
	if (confirmationId === undefined) throw new Error('The answer names no confirmation');
	return confirmationId;
}

export { checked, confirmWeeks, createWeekly, WEEKLY };
