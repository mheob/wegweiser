import { describe, expect, it } from 'vite-plus/test';

import { checkOutage, type OutageDraft, outageDraftOf } from '#/maintenance/plan-draft';

const draft = (changes: Partial<OutageDraft>): OutageDraft => ({
	...outageDraftOf(null),
	from: '2027-04-14',
	text: 'Aufzug 2',
	...changes,
});

describe(checkOutage, () => {
	it('takes an outage without an end, and one with times', () => {
		expect(checkOutage(draft({})).outage).toStrictEqual({
			from: { date: '2027-04-14', time: null },
			text: 'Aufzug 2',
			until: null,
		});
		expect(
			checkOutage(draft({ fromTime: '08:00', until: '2027-04-14', untilTime: '12:00' })).outage,
		).toStrictEqual({
			from: { date: '2027-04-14', time: '08:00' },
			text: 'Aufzug 2',
			until: { date: '2027-04-14', time: '12:00' },
		});
	});

	it.each([
		{ changes: { from: '' }, field: 'from' },
		{ changes: { text: ' ' }, field: 'text' },
		{ changes: { until: '2027-04-13' }, field: 'until' },
		{ changes: { untilTime: '12:00' }, field: 'until' },
	])('refuses $changes', ({ changes, field }) => {
		const { outage, problems } = checkOutage(draft(changes));

		expect(outage).toBeNull();
		expect([...problems.keys()]).toStrictEqual([field]);
	});

	it('starts from what is stored', () => {
		const outage = {
			from: { date: '2027-04-14', time: '08:00' },
			text: 'Aufzug 2',
			until: null,
		};

		expect(checkOutage(outageDraftOf(outage)).outage).toStrictEqual(outage);
	});
});
