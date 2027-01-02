import { describe, expect, it } from 'vite-plus/test';

import {
	checkClose,
	type CloseDraft,
	closeDraftOf,
	continuationOf,
	isExpiredExecution,
} from '#/maintenance/close-draft';
import { exampleDate, exampleEntry } from '#/maintenance/testing/example-maintenance';

const TODAY = '2027-10-15';
const ENTRY = exampleEntry(1, {
	interval: { count: 3, unit: 'month' },
	rhythmStart: '2027-03-31',
});
const OPEN = exampleDate(1, { due: '2027-03-31' });
const CONTEXT = { date: OPEN, entry: ENTRY, today: TODAY };

const draft = (changes: Partial<CloseDraft> = {}): CloseDraft => ({
	...closeDraftOf('done', OPEN, TODAY),
	result: 'no_findings',
	...changes,
});

describe(continuationOf, () => {
	it('suggests the next date after the chosen day and names those skipped', () => {
		expect(continuationOf(CONTEXT, OPEN, TODAY)).toStrictEqual({
			next: '2027-12-31',
			skipped: ['2027-06-30', '2027-09-30'],
		});
		expect(continuationOf(CONTEXT, OPEN, '2027-04-02')).toStrictEqual({
			next: '2027-06-30',
			skipped: [],
		});
	});

	it.each(['', '0202-01-01', '2027-10-16', '9999-01-01'])(
		'suggests nothing for the day "%s"',
		(day) => {
			expect(continuationOf(CONTEXT, OPEN, day)).toBeNull();
		},
	);
});

describe(checkClose, () => {
	it('records the execution with today and the suggested next date', () => {
		expect(checkClose('done', draft({ note: '  ' }), CONTEXT).body?.input).toStrictEqual({
			doneOn: TODAY,
			next: '2027-12-31',
			note: null,
			participants: null,
			reportSeen: false,
			result: 'no_findings',
		});
	});

	it('follows the chosen day, but not over a next date the person entered', () => {
		expect(checkClose('done', draft({ doneOn: '2027-04-02' }), CONTEXT).body?.input).toMatchObject({
			next: '2027-06-30',
		});
		expect(
			checkClose('done', draft({ doneOn: '2027-04-02', next: '2027-05-01' }), CONTEXT).body?.input,
		).toMatchObject({ next: '2027-05-01' });
	});

	it.each([
		{ changes: { result: '' as const }, field: 'result' },
		{ changes: { doneOn: '2027-10-16' }, field: 'doneOn' },
		{ changes: { doneOn: '' }, field: 'doneOn' },
		{ changes: { next: TODAY }, field: 'next' },
		{ changes: { next: '' }, field: 'next' },
		{ changes: { note: 'a'.repeat(2001) }, field: 'note' },
		{ changes: { participants: 'a'.repeat(501) }, field: 'participants' },
	])('refuses $field', ({ changes, field }) => {
		const { body, problems } = checkClose('done', draft(changes), CONTEXT);

		expect(body).toBeNull();
		expect([...problems.keys()]).toContain(field);
	});

	it('has no next date for a single one', () => {
		const once = exampleEntry(2, { interval: { unit: 'once' } });

		expect(checkClose('done', draft(), { ...CONTEXT, entry: once }).body?.input).toMatchObject({
			next: null,
		});
	});

	it('drops with a reason and the next date after today', () => {
		expect(checkClose('drop', draft({ reason: ' ' }), CONTEXT).problems.has('reason')).toBe(true);
		expect(checkClose('drop', draft({ reason: 'Umbau' }), CONTEXT).body?.input).toStrictEqual({
			next: '2027-12-31',
			reason: 'Umbau',
		});
	});

	it('records an earlier execution, with a due date only when entered', () => {
		const past = draft({ doneOn: '2026-05-01' });

		expect(checkClose('past', past, CONTEXT).body?.input).not.toHaveProperty('due');
		expect(checkClose('past', { ...past, due: '2026-04-01' }, CONTEXT).body?.input).toMatchObject({
			due: '2026-04-01',
		});
	});

	it('starts a correction from the record', () => {
		const done = exampleDate(3, {
			doneOn: '2027-03-01',
			note: 'Alles gut.',
			participants: 'Erika Beispiel',
			reportSeenAt: '2027-03-02T10:00:00.000Z',
			result: 'defect',
			state: 'done',
		});

		expect(
			checkClose('correct', closeDraftOf('correct', done, TODAY), { ...CONTEXT, date: done }).body
				?.input,
		).toStrictEqual({
			doneOn: '2027-03-01',
			note: 'Alles gut.',
			participants: 'Erika Beispiel',
			reportSeen: true,
			result: 'defect',
		});
	});
});

describe(isExpiredExecution, () => {
	it.each([
		{ day: '2017-10-14', expired: true },
		{ day: '2017-10-15', expired: false },
		{ day: '', expired: false },
	])('says for $day: $expired', ({ day, expired }) => {
		expect(isExpiredExecution(day, TODAY)).toBe(expired);
	});
});
