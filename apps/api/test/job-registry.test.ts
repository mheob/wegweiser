import { afterEach, describe, expect, it } from 'vite-plus/test';

import { JOBS, MAX_DAILY_WAKE_UPS, dailyWakeUps } from '#/jobs/job-registry';
import { JobRunner } from '#/jobs/job-runner';
import { createTestApp, type TestApp } from '#test/test-app';

const JOB_NAMES = JOBS.map(({ name }) => name);

describe('the job registry', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('runs each job at most once an hour', () => {
		expect(JOBS.filter(({ schedule }) => !/^\d+ /u.test(schedule))).toStrictEqual([]);
	});

	it('wakes the database at most 16 times a day', () => {
		expect(dailyWakeUps(JOBS)).toHaveLength(13);
		expect(MAX_DAILY_WAKE_UPS).toBe(16);
		expect(dailyWakeUps(JOBS).length).toBeLessThanOrEqual(MAX_DAILY_WAKE_UPS);
	});

	it('counts shared times once', () => {
		expect(dailyWakeUps([{ schedule: '0 2 * * *' }, { schedule: '0 */2 * * *' }])).toHaveLength(12);
	});

	it.each([
		['5 * * * *', 24, '00:05'],
		['30 5,6 * * *', 2, '05:30'],
	])('reads %s', (schedule, count, first) => {
		const times = dailyWakeUps([{ schedule }]);

		expect(times).toHaveLength(count);
		expect(times[0]).toBe(first);
	});

	it.each([
		'0 2 * * 1',
		'0 2 1 * *',
		'* 2 * * *',
		'*/5 * * * *',
		'0 24 * * *',
		'60 1 * * *',
		'0 1-3 * * *',
		'0 */0 * * *',
		'0 2',
	])('knows only daily patterns: %s', (schedule) => {
		expect(() => dailyWakeUps([{ schedule }])).toThrow(schedule);
	});

	it.each(JOB_NAMES)('has a handler for %s', async (name) => {
		app = await createTestApp();

		await expect(app.get(JobRunner).run(name, 'internal')).resolves.toMatchObject({
			status: 'succeeded',
		});
	});
});
