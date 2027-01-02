import { describe, expect, it } from 'vite-plus/test';

import { dateStatus } from '#/maintenance/maintenance-status-chip';
import { doneDate, exampleDate, exampleEntry } from '#/maintenance/testing/example-maintenance';

const EXPECTED = exampleEntry(1);
const NONE = exampleEntry(2, { reportExpected: false });
const SEEN = '2027-01-02T10:00:00.000Z';

describe(dateStatus, () => {
	it.each([
		{ date: exampleDate(1), entry: EXPECTED, status: 'open' },
		{
			date: exampleDate(1, { appointment: { date: '2027-03-01', time: null } }),
			entry: EXPECTED,
			status: 'appointment_set',
		},
		{ date: doneDate(1, '2027-01-01'), entry: EXPECTED, status: 'hv_done' },
		{
			date: doneDate(1, '2027-01-01', { reportSeenAt: SEEN }),
			entry: EXPECTED,
			status: 'report_seen',
		},
		{ date: doneDate(1, '2027-01-01'), entry: NONE, status: 'done' },
		{ date: exampleDate(1, { state: 'dropped' }), entry: EXPECTED, status: 'dropped' },
		{ date: exampleDate(1, { state: 'not_done' }), entry: EXPECTED, status: 'not_done' },
	])('says $status', ({ date, entry, status }) => {
		expect(dateStatus(entry, date)).toBe(status);
	});
});
