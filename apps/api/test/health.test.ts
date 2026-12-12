import { API_PATHS, healthResponseSchema } from '@wegweiser/shared';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Db } from '../src/db/client.js';
import { createTestApp, type TestApp } from './support/test-app.js';

/**
 * A database stub that has only the method the health check calls.
 *
 * @param execute - Stands in for `Db.execute`.
 * @returns The stub, typed as `Db`.
 */
function stubDb(execute: () => Promise<unknown>): Db {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the health check calls only `execute`
	return { execute } as unknown as Db;
}

/**
 * Stands in for a query to a database that does not answer.
 *
 * @returns A promise that never settles.
 */
async function neverSettles(): Promise<never> {
	// oxlint-disable-next-line promise/avoid-new -- nothing settles it, on purpose
	return new Promise(() => {
		// never resolves or rejects
	});
}

describe('health check (GET /api/health)', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('reports ok when the database answers', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get(API_PATHS.health);

		expect(res.status).toBe(200);
		expect(healthResponseSchema.parse(res.body)).toStrictEqual({
			db: 'ok',
			status: 'ok',
			version: 'test',
		});
	});

	it('reports degraded with 503 when the database fails', async () => {
		const brokenDb = stubDb(vi.fn<() => Promise<unknown>>().mockRejectedValue(new Error('down')));
		app = await createTestApp({ db: brokenDb });
		const res = await request(app.getHttpServer()).get(API_PATHS.health);

		expect(res.status).toBe(503);
		expect(res.body).toStrictEqual({ db: 'error', status: 'degraded', version: 'test' });
	});

	it('reports degraded when the database does not answer in time', async () => {
		app = await createTestApp({ db: stubDb(neverSettles) });
		const res = await request(app.getHttpServer()).get(API_PATHS.health).timeout(5000);

		expect(res.status).toBe(503);
	});

	it('sets secure headers', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get(API_PATHS.health);

		expect(res.headers['x-content-type-options']).toBe('nosniff');
		expect(res.headers['x-powered-by']).toBeUndefined();
	});
});
