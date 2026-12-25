import { afterEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { jobRuns } from '#/db/schema';
import { InternalScheduler } from '#/jobs/internal-scheduler';
import { JOBS } from '#/jobs/job-registry';
import { createTestApp, type TestApp } from '#test/test-app';

describe('the internal scheduler', () => {
	let app: TestApp | undefined;

	async function start(scheduler: 'internal' | 'off'): Promise<InternalScheduler> {
		app = await createTestApp({ config: { scheduler } });
		return app.get(InternalScheduler);
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('schedules every job in UTC when switched on', async () => {
		const scheduler = await start('internal');

		expect(scheduler.scheduled()).toStrictEqual(
			JOBS.map(({ name, schedule }) => ({ isStopped: false, name, pattern: schedule })),
		);

		const next = scheduler.nextRun('retention');

		expect(next?.toISOString()).toMatch(/T02:00:00\.000Z$/u);
	});

	it('schedules nothing by default', async () => {
		const scheduler = await start('off');

		expect(scheduler.scheduled()).toStrictEqual([]);
	});

	it('sends a triggered job through the runner', async () => {
		const scheduler = await start('internal');
		await scheduler.trigger('retention');

		await expect(
			app?.get<Db>(DB).select({ job: jobRuns.job, trigger: jobRuns.trigger }).from(jobRuns),
		).resolves.toStrictEqual([{ job: 'retention', trigger: 'internal' }]);
	});

	it('stops on shutdown', async () => {
		const scheduler = await start('internal');
		await app?.close();
		app = undefined;

		expect(scheduler.scheduled()).toMatchObject(JOBS.map(() => ({ isStopped: true })));
	});
});
