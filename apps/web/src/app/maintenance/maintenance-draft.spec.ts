import { describe, expect, it } from 'vite-plus/test';

import {
	checkDraft,
	chooseKind,
	draftOf,
	isChanged,
	type MaintenanceDraft,
} from '#/maintenance/maintenance-draft';
import { exampleEntry } from '#/maintenance/testing/example-maintenance';

const FILLED: MaintenanceDraft = {
	...draftOf(null),
	due: '2027-03-31',
	name: ' Wartung Aufzug 1 ',
	performer: 'property_management',
	place: 'Aufzug 1',
};

/**
 * @param changes - What differs from a filled form.
 * @returns The fields with a problem, each with the key of its text.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the note of the draft is a document of mutable arrays
const problemsOf = (changes: Partial<MaintenanceDraft>): Record<string, string> =>
	Object.fromEntries(
		[...checkDraft({ ...FILLED, ...changes }, true).problems].map(([field, { key }]) => [
			field,
			key,
		]),
	);

describe('the draft of an entry', () => {
	it('starts as a yearly maintenance with report, without outage and with 7 days to announce', () => {
		expect(draftOf(null)).toMatchObject({
			announceDays: '7',
			count: '1',
			kind: 'maintenance',
			outage: false,
			reportExpected: true,
			unit: 'year',
		});
	});

	it.each([
		{ kind: 'maintenance', report: true },
		{ kind: 'inspection', report: true },
		{ kind: 'own_check', report: false },
	] as const)('presets the report of $kind while untouched', ({ kind, report }) => {
		expect(chooseKind(draftOf(null), kind, false).reportExpected).toBe(report);
		expect(chooseKind({ ...draftOf(null), reportExpected: !report }, kind, true)).toMatchObject({
			kind,
			reportExpected: !report,
		});
	});

	it('sends what the api takes', () => {
		expect(checkDraft(FILLED, true)).toStrictEqual({
			due: '2027-03-31',
			input: {
				announceDays: null,
				interval: { count: 1, unit: 'year' },
				kind: 'maintenance',
				name: 'Wartung Aufzug 1',
				note: null,
				performer: 'property_management',
				place: 'Aufzug 1',
				providerId: null,
				reportExpected: true,
				responsibleIds: [],
			},
			problems: new Map(),
		});
	});

	it('sends no count for once, the days of an outage, and a provider only when one carries it out', () => {
		const provider = '11111111-0000-4000-8000-000000000001';
		const { input } = checkDraft(
			{
				...FILLED,
				announceDays: '14',
				count: '',
				outage: true,
				performer: 'board',
				providerId: provider,
				unit: 'once',
			},
			false,
		);

		expect(input).toMatchObject({ announceDays: 14, interval: { unit: 'once' }, providerId: null });
	});

	it('names every field that is missing', () => {
		expect(problemsOf({ due: '', name: ' ', performer: 'provider', place: '' })).toStrictEqual({
			due: 'maintenance.form.dueError',
			name: 'maintenance.form.nameError',
			place: 'maintenance.form.placeError',
			providerId: 'maintenance.form.providerError',
		});
	});

	it.each([
		{ changes: { count: '1', unit: 'week' }, key: 'maintenance.form.weekly' },
		{ changes: { count: '' }, key: 'maintenance.form.countError' },
		{ changes: { count: '61' }, key: 'maintenance.form.countError' },
		{ changes: { count: '1.5' }, key: 'maintenance.form.countError' },
	] as const)('refuses the interval $changes', ({ changes, key }) => {
		expect(problemsOf(changes)).toStrictEqual({ count: key });
	});

	it('sends every week without report and outage, whatever was chosen before', () => {
		const draft = { ...FILLED, outage: true, reportExpected: true, unit: 'weekly' } as const;

		for (const isNew of [true, false]) {
			expect(checkDraft({ ...draft, announceDays: 'x', count: '' }, isNew).input).toMatchObject({
				announceDays: null,
				interval: { count: 1, unit: 'week' },
				reportExpected: false,
			});
		}
	});

	it('opens a weekly entry as such', () => {
		const entry = exampleEntry(1, { interval: { count: 1, unit: 'week' } });

		expect(draftOf(entry).unit).toBe('weekly');
		expect(draftOf({ ...entry, interval: { count: 2, unit: 'week' } }).unit).toBe('week');
	});

	it('says that another rhythm cannot become weekly', () => {
		const { problems } = checkDraft({ ...FILLED, count: '1', unit: 'week' }, false);

		expect(problems.get('count')?.key).toBe('maintenance.form.rhythmFixed');
	});

	it('takes every two weeks', () => {
		expect(problemsOf({ count: '2', unit: 'week' })).toStrictEqual({});
	});

	it.each(['', '-1', '91'])('refuses "%s" days to announce an outage', (announceDays) => {
		expect(problemsOf({ announceDays, outage: true })).toStrictEqual({
			announceDays: 'maintenance.form.announceError',
		});
	});

	it('needs no due date to change an entry', () => {
		expect(checkDraft({ ...FILLED, due: '' }, false).problems.size).toBe(0);
	});

	it('refuses a day out of range and a name that is too long', () => {
		expect(problemsOf({ due: '2100-01-01', name: 'x'.repeat(201) })).toStrictEqual({
			due: 'maintenance.form.dueError',
			name: 'maintenance.form.tooLong',
		});
	});

	it('is changed by any field, not by the order of the people', () => {
		const base = draftOf(
			exampleEntry(1, {
				responsible: [
					{ active: true, id: 'a', name: 'A' },
					{ active: true, id: 'b', name: 'B' },
				],
			}),
		);

		expect(isChanged({ ...base, responsibleIds: ['b', 'a'] }, base)).toBe(false);
		expect(isChanged({ ...base, place: 'Dach' }, base)).toBe(true);
	});
});
