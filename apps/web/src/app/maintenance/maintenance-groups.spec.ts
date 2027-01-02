import type { ListedMaintenance } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { groupMaintenance, type MaintenanceFilter } from '#/maintenance/maintenance-groups';
import { doneDate, exampleDate, exampleEntry } from '#/maintenance/testing/example-maintenance';

const TODAY = '2027-03-01';
const ALL: MaintenanceFilter = { ended: false, kind: '', performer: '' };
const OWN = { performer: 'board', reportExpected: false } as const;

/**
 * @param n - A number that tells the entry apart.
 * @param due - The due date.
 * @param appointment - The day of the appointment, if there is one.
 * @returns An own entry with an open date.
 */
const dated = (n: number, due: string, appointment: string | null): ListedMaintenance => {
	const booked = appointment === null ? null : { date: appointment, time: null };
	return exampleEntry(n, { ...OWN, dates: [exampleDate(n, { appointment: booked, due })] });
};

describe(groupMaintenance, () => {
	it('lists what to do by the day it has to happen, with a line for each reason', () => {
		const entries = [
			// To be announced by 03-03, and the appointment is ahead.
			exampleEntry(1, {
				...OWN,
				announceDays: 7,
				dates: [
					exampleDate(1, { appointment: { date: '2027-03-10', time: null }, due: '2027-04-01' }),
				],
			}),
			// Overdue since 02-01 and without an appointment: two lines.
			exampleEntry(2, { dates: [exampleDate(2, { due: '2027-02-01' })] }),
			// The report of 01-15 is missing.
			exampleEntry(3, { dates: [doneDate(3, '2027-01-15')] }),
		];

		const { toDo } = groupMaintenance(entries, ALL, TODAY);

		expect(toDo.map(({ entry, point }) => [entry.name, point.kind, point.on])).toStrictEqual([
			['Eintrag 3', 'report_missing', '2027-01-15'],
			['Eintrag 2', 'overdue', '2027-02-01'],
			['Eintrag 2', 'appointment_missing', '2027-02-01'],
			['Eintrag 1', 'announce', '2027-03-03'],
		]);
	});

	it('lists the next 90 days by the appointment, else by the due date', () => {
		const entries = [
			dated(1, '2027-05-30', null),
			dated(2, '2027-05-31', null),
			dated(3, '2027-08-01', '2027-03-05'),
			// Overdue without an appointment: only among the things to do.
			dated(4, '2027-02-28', null),
			dated(5, '2027-02-28', '2027-03-02'),
			dated(6, '2027-03-01', null),
		];

		const { ahead } = groupMaintenance(entries, ALL, TODAY);

		expect(ahead.map(({ entry, on }) => [entry.name, on])).toStrictEqual([
			['Eintrag 6', '2027-03-01'],
			['Eintrag 5', '2027-03-02'],
			['Eintrag 3', '2027-03-05'],
			['Eintrag 1', '2027-05-30'],
		]);
	});

	it('takes an appointment only while it is to come, and either day of a date', () => {
		const entries = [
			// The appointment has passed, the due date is still ahead.
			dated(1, '2027-03-20', '2027-02-20'),
			// Due in the window, with an appointment after it.
			dated(2, '2027-03-10', '2027-08-01'),
			// Both passed, or neither in the window.
			dated(3, '2027-02-01', '2027-02-20'),
			dated(4, '2027-02-01', '2027-08-01'),
		];

		const { ahead } = groupMaintenance(entries, ALL, TODAY);

		expect(ahead.map(({ appointment, entry, on }) => [entry.name, on, appointment])).toStrictEqual([
			['Eintrag 1', '2027-03-20', null],
			['Eintrag 2', '2027-08-01', { date: '2027-08-01', time: null }],
		]);
	});

	it('groups all by place and sorts both with umlauts as German does', () => {
		const entries = [
			exampleEntry(1, { name: 'Zaun', place: 'Zufahrt' }),
			exampleEntry(2, { name: 'Ölwanne', place: 'Keller' }),
			exampleEntry(3, { name: 'Pumpe', place: 'Keller' }),
			exampleEntry(4, { name: 'Ofen', place: 'Keller' }),
			exampleEntry(5, { name: 'Tor', place: 'Außenanlage' }),
		];

		const { byPlace } = groupMaintenance(entries, ALL, TODAY);

		expect(
			byPlace.map(({ place, rows }) => [place, rows.map(({ entry }) => entry.name)]),
		).toStrictEqual([
			['Außenanlage', ['Tor']],
			['Keller', ['Ofen', 'Ölwanne', 'Pumpe']],
			['Zufahrt', ['Zaun']],
		]);
	});

	it('gives each row its open date and its last execution', () => {
		const entry = exampleEntry(1, {
			dates: [exampleDate(1), doneDate(2, '2026-01-01'), doneDate(3, '2027-01-01')],
		});

		const rows = groupMaintenance([entry], ALL, TODAY).byPlace.flatMap((group) => group.rows);

		expect(rows.map(({ last, next }) => [next?.id, last?.id])).toStrictEqual([
			[entry.dates[0]?.id, entry.dates[2]?.id],
		]);
	});

	it('combines the filters for all three lists', () => {
		const late = { dates: [exampleDate(1, { due: '2027-02-01' })] };
		const entries = [
			exampleEntry(1, { ...late, kind: 'inspection', performer: 'house_staff' }),
			exampleEntry(2, { ...late, kind: 'inspection', performer: 'board' }),
			exampleEntry(3, { ...late, kind: 'own_check', performer: 'house_staff' }),
		];

		const groups = groupMaintenance(
			entries,
			{ ...ALL, kind: 'inspection', performer: 'house_staff' },
			TODAY,
		);

		expect(groups.toDo.map(({ entry }) => entry.name)).toStrictEqual(['Eintrag 1']);
		expect(groups.byPlace.flatMap(({ rows }) => rows)).toHaveLength(1);
		expect(groups.count).toBe(1);
	});

	it('shows ended entries only with the switch, but still asks for their reports', () => {
		const ended = { endedAt: '2027-01-01T10:00:00.000Z' };
		const entries = [
			exampleEntry(1, { ...ended, dates: [doneDate(1, '2027-01-15')] }),
			exampleEntry(2, { ...ended, dates: [] }),
		];

		const hidden = groupMaintenance(entries, ALL, TODAY);
		const shown = groupMaintenance(entries, { ...ALL, ended: true }, TODAY);

		expect(hidden.byPlace).toStrictEqual([]);
		expect(hidden.toDo.map(({ entry }) => entry.name)).toStrictEqual(['Eintrag 1']);
		expect(hidden.count).toBe(1);
		expect(shown.byPlace.flatMap(({ rows }) => rows)).toHaveLength(2);
		expect(shown.count).toBe(2);
	});
});
