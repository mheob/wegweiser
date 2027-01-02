/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	addDays,
	type ListedMaintenance,
	type MaintenanceDate,
	type MaintenanceDetail,
	type WeekMark,
	weeksOfYear,
} from '@wegweiser/shared';

import { todayInBerlin } from '#/tasks/due-date';

const OPEN: MaintenanceDate = {
	announcedOn: null,
	appointment: null,
	doneOn: null,
	dropReason: null,
	due: '2999-01-01',
	files: [],
	id: '22222222-0000-4000-8000-000000000000',
	note: null,
	originalDue: '2999-01-01',
	outage: null,
	participants: null,
	reportSeenAt: null,
	result: null,
	state: 'open',
};

const ENTRY: ListedMaintenance = {
	announceDays: null,
	dates: [],
	endedAt: null,
	id: '33333333-0000-4000-8000-000000000000',
	interval: { count: 1, unit: 'year' },
	kind: 'maintenance',
	name: '',
	note: null,
	performer: 'property_management',
	place: 'Haus A',
	provider: null,
	reportExpected: true,
	responsible: [],
	revision: 1,
	rhythmStart: '2026-01-01',
	weekly: null,
};

/** What the ids begin with. */
const ID_HEADS = { confirmation: '44444444', date: '22222222', entry: '33333333' } as const;

/** The width of the last group of an id. */
const ID_TAIL = 12;

/** Days from today to the dates of the examples. */
const DAYS = {
	ahead: 70,
	announced: 40,
	appointment: 12,
	done: -60,
	longAgo: -400,
	overdue: -20,
	past: -200,
} as const;

/**
 * @param kind - What the id is for.
 * @param n - A number.
 * @returns An id that ends in `n`, for entries, dates and confirmations of specs and stories.
 */
const idOf = (kind: keyof typeof ID_HEADS, n: number): string =>
	`${ID_HEADS[kind]}-0000-4000-8000-${String(n).padStart(ID_TAIL, '0')}`;

/**
 * @param n - A number that tells the date apart.
 * @param changes - What differs from an open date far ahead.
 * @returns An invented date; its original day is the due day unless given.
 */
function exampleDate(n: number, changes: Partial<MaintenanceDate> = {}): MaintenanceDate {
	return {
		...OPEN,
		id: idOf('date', n),
		originalDue: changes.due ?? OPEN.due,
		...changes,
	};
}

/**
 * @param n - A number that tells the entry apart.
 * @param changes - What differs from a yearly maintenance by the property management.
 * @returns An invented entry.
 */
function exampleEntry(n: number, changes: Partial<ListedMaintenance> = {}): ListedMaintenance {
	return {
		...ENTRY,
		dates: [exampleDate(n)],
		id: idOf('entry', n),
		name: `Eintrag ${String(n)}`,
		...changes,
	};
}

/**
 * @param n - A number that tells the date apart.
 * @param doneOn - The day it was done.
 * @param changes - What else differs.
 * @returns An invented date that was done.
 */
function doneDate(
	n: number,
	doneOn: string,
	changes: Partial<MaintenanceDate> = {},
): MaintenanceDate {
	return exampleDate(n, { doneOn, due: doneOn, result: 'no_findings', state: 'done', ...changes });
}

/**
 * @param today - The day in Berlin; the dates are counted from it, so that the groups stay the same.
 * @returns Invented entries: one overdue, one to announce with an appointment, one without a report,
 *   one ahead, one far ahead and one ended.
 */
function exampleMaintenance(today: string = todayInBerlin(new Date())): ListedMaintenance[] {
	const appointment = { date: addDays(today, DAYS.appointment), time: '09:00' };
	return [
		exampleEntry(1, {
			dates: [exampleDate(1, { due: addDays(today, DAYS.overdue) })],
			interval: { count: 3, unit: 'month' },
			kind: 'own_check',
			name: 'Sichtprüfung Gelände',
			place: 'Außenanlage',
			reportExpected: false,
		}),
		exampleEntry(2, {
			announceDays: 7,
			dates: [
				exampleDate(2, { appointment, due: addDays(today, DAYS.announced) }),
				doneDate(3, addDays(today, DAYS.done)),
			],
			name: 'Wartung Aufzug 1',
			performer: 'provider',
			place: 'Aufzug 1',
			provider: {
				archived: false,
				company: 'Beispiel Aufzüge GmbH',
				id: '11111111-0000-4000-8000-000000000001',
			},
		}),
		exampleEntry(3, {
			dates: [
				exampleDate(4, { due: addDays(today, DAYS.ahead) }),
				doneDate(5, addDays(today, DAYS.past), { reportSeenAt: '2026-01-01T10:00:00.000Z' }),
			],
			interval: { count: 2, unit: 'week' },
			name: 'Übung Aufzugswärter',
			performer: 'lift_attendants',
			place: 'Aufzug 1',
		}),
		exampleEntry(4, { kind: 'inspection', name: 'Prüfung Blitzschutz', place: 'Dach' }),
		exampleEntry(5, {
			dates: [doneDate(6, addDays(today, DAYS.longAgo))],
			endedAt: '2026-01-01T10:00:00.000Z',
			interval: { unit: 'once' },
			name: 'Tausch Rauchmelder',
			performer: 'house_staff',
			place: 'Treppenhaus',
			reportExpected: false,
		}),
	];
}

/**
 * @param changes - What differs from an entry in use with one open date far ahead.
 * @returns An invented detail of an entry, as the api answers it.
 */
function exampleDetail(changes: Partial<MaintenanceDetail> = {}): MaintenanceDetail {
	return {
		...exampleEntry(1, { name: 'Wartung Aufzug 1', place: 'Aufzug 1' }),
		confirmations: [],
		filesEnabled: true,
		history: [],
		reopenableDateId: null,
		...changes,
	};
}

/**
 * @param today - The day in Berlin.
 * @returns An invented entry with an outage to announce, a log of a done date without a report, a
 *   dropped one and one that was not done, and its history.
 */
function exampleLogged(today: string = todayInBerlin(new Date())): MaintenanceDetail {
	const open = exampleDate(2, {
		due: addDays(today, DAYS.announced),
		outage: {
			from: { date: addDays(today, DAYS.appointment), time: '08:00' },
			text: 'Aufzug 1 steht',
			until: { date: addDays(today, DAYS.appointment), time: '12:00' },
		},
	});
	const done = doneDate(3, addDays(today, DAYS.done), {
		note: 'Seile geprüft.',
		participants: 'Erika Beispiel',
	});
	return exampleDetail({
		announceDays: 7,
		dates: [
			open,
			done,
			exampleDate(4, {
				dropReason: 'Der Aufzug wurde umgebaut.',
				due: addDays(today, DAYS.past),
				state: 'dropped',
			}),
			exampleDate(5, { due: addDays(today, DAYS.longAgo), state: 'not_done' }),
		],
		history: [
			{
				actor: { active: true, id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11', name: 'Erika Beispiel' },
				date: done.due,
				fields: [],
				id: '1',
				kind: 'done',
				occurredAt: '2026-11-03T10:00:00.000Z',
			},
		],
		name: 'Wartung Aufzug 1',
		reopenableDateId: done.id,
	});
}

/** The calendar weeks of the example: confirmed in two steps, one dropped and one forgotten. */
const WEEKS = { defect: 3, dropped: 4, firstStep: 8, forgotten: 9, last: 12 } as const;

/**
 * @param year - A year of calendar weeks.
 * @returns An invented entry that is checked every week of it since the first one. The weeks 1 to 12
 *   are confirmed in two steps, but for week 4, which is dropped, and week 9, which is forgotten.
 */
function exampleWeekly(year: number): MaintenanceDetail {
	const [first = ''] = weeksOfYear(year);
	const marks = weeksOfYear(year)
		.slice(0, WEEKS.last)
		.flatMap((week, index): WeekMark[] => {
			const number = index + 1;
			const base = { confirmationId: null, note: null, reason: null, result: null, week };
			if (number === WEEKS.forgotten) return [];
			if (number === WEEKS.dropped) {
				return [{ ...base, reason: 'Die Anlage war außer Betrieb.', state: 'dropped' }];
			}
			const defect = number === WEEKS.defect;
			return [
				{
					...base,
					confirmationId: idOf('confirmation', number <= WEEKS.firstStep ? 1 : 2),
					note: defect ? 'Das Licht im Aufzug flackert.' : null,
					result: defect ? 'defect' : 'no_findings',
					state: 'confirmed',
				},
			];
		});
	const actor = {
		active: true,
		id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11',
		name: 'Erika Beispiel',
	};
	return exampleDetail({
		confirmations: [1, 2].map((n) => ({
			createdAt: `${String(year)}-0${String(n + 1)}-28T10:00:00.000Z`,
			createdBy: actor,
			files: [],
			id: idOf('confirmation', n),
		})),
		dates: [],
		history: [
			{
				actor,
				date: null,
				fields: [],
				id: '1',
				kind: 'weeks_confirmed',
				occurredAt: `${String(year)}-02-28T10:00:00.000Z`,
				weeks: marks
					.filter(({ confirmationId }) => confirmationId === idOf('confirmation', 1))
					.map(({ week }) => week),
			},
		],
		interval: { count: 1, unit: 'week' },
		kind: 'own_check',
		name: 'Kontrolle Aufzug 1',
		performer: 'house_staff',
		reportExpected: false,
		rhythmStart: first,
		weekly: { marks, periods: [{ from: first, to: null }] },
	});
}

export {
	doneDate,
	exampleDate,
	exampleDetail,
	exampleEntry,
	exampleLogged,
	exampleMaintenance,
	exampleWeekly,
};
