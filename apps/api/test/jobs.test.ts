import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { tryTakeLease } from '#/db/jobs';
import { jobRuns } from '#/db/schema';
import { RetentionService } from '#/retention/retention.service';
import { captureLogs } from '#test/logs';
import { createTestApp, type TestApp } from '#test/test-app';
import { answerOf } from '#test/users';

// An invented example value.
const SECRET = 'beispiel-geheimnis-fuer-die-jobs-0123456789';
const NOW = new Date('2027-01-15T02:00:00Z');
const HOUR_MS = 3_600_000;
const RETENTION = '/api/jobs/retention';

/**
 * @param app - The app under test.
 * @param path - The path.
 * @param authorization - The header, or `undefined` for none.
 * @returns The answer.
 */
async function call(app: TestApp, path: string, authorization?: string): Promise<request.Response> {
	const req = request(app.getHttpServer()).get(path);
	return authorization === undefined ? req : req.set('Authorization', authorization);
}

/**
 * @param app - The app under test.
 * @returns Every recorded run.
 */
async function runs(app: TestApp): Promise<unknown[]> {
	return app
		.get<Db>(DB)
		.select({ job: jobRuns.job, status: jobRuns.status, trigger: jobRuns.trigger })
		.from(jobRuns);
}

describe('scheduled jobs (GET /api/jobs/:name)', () => {
	let app: TestApp | undefined;

	async function start(cronSecret: string | null = SECRET): Promise<TestApp> {
		app = await createTestApp({ clock: { now: () => NOW }, config: { cronSecret } });
		return app;
	}

	afterEach(async () => {
		vi.restoreAllMocks();
		await app?.close();
		app = undefined;
	});

	it('runs a job with the right secret', async () => {
		const current = await start();
		const res = await call(current, RETENTION, `Bearer ${SECRET}`);

		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({
			counts: { deactivatedPeople: 0, notifications: 0 },
			job: 'retention',
			status: 'succeeded',
		});
		await expect(runs(current)).resolves.toStrictEqual([
			{ job: 'retention', status: 'succeeded', trigger: 'http' },
		]);
	});

	it.each([
		['no header', undefined],
		['a wrong secret', 'Bearer wrong'],
		['the bare secret', SECRET],
	])('refuses %s', async (_case, authorization) => {
		const current = await start();

		expect(answerOf(await call(current, RETENTION, authorization))).toStrictEqual({
			body: { error: 'unauthenticated' },
			status: 401,
		});
		await expect(runs(current)).resolves.toStrictEqual([]);
	});

	it('answers 404 for an unknown job', async () => {
		const current = await start();

		expect(answerOf(await call(current, '/api/jobs/nope', `Bearer ${SECRET}`))).toStrictEqual({
			body: { error: 'not_found' },
			status: 404,
		});
	});

	it('is off without a secret', async () => {
		const current = await start(null);

		expect(answerOf(await call(current, RETENTION, `Bearer ${SECRET}`))).toStrictEqual({
			body: { error: 'not_found' },
			status: 404,
		});
	});

	it('skips while another run holds the lease', async () => {
		const current = await start();
		await tryTakeLease(current.get<Db>(DB), 'retention', randomUUID(), NOW);
		const res = await call(current, RETENTION, `Bearer ${SECRET}`);

		expect(answerOf(res)).toStrictEqual({
			body: { counts: {}, job: 'retention', status: 'skipped' },
			status: 200,
		});
		await expect(runs(current)).resolves.toStrictEqual([]);
	});

	it('takes over an expired lease', async () => {
		const current = await start();
		const longAgo = new Date(NOW.getTime() - HOUR_MS);
		await tryTakeLease(current.get<Db>(DB), 'retention', randomUUID(), longAgo);
		const res = await call(current, RETENTION, `Bearer ${SECRET}`);

		expect(res.body).toMatchObject({ status: 'succeeded' });
	});

	it('records a failed run and frees the lease', async () => {
		const current = await start();
		const logs = captureLogs();
		const run = vi
			.spyOn(current.get(RetentionService), 'run')
			.mockRejectedValueOnce(new TypeError('max@example.org'));

		expect(answerOf(await call(current, RETENTION, `Bearer ${SECRET}`))).toStrictEqual({
			body: { error: 'internal_error' },
			status: 500,
		});
		expect(logs()).toContain('Job retention failed: TypeError');
		expect(logs()).not.toContain('max@example.org');

		run.mockRestore();
		await call(current, RETENTION, `Bearer ${SECRET}`);

		await expect(runs(current)).resolves.toMatchObject([
			{ status: 'failed' },
			{ status: 'succeeded' },
		]);
	});
});
