import { IncomingMessage, type Server, ServerResponse, createServer } from 'node:http';
import { Socket } from 'node:net';

import { API_PATHS, healthResponseSchema, identityResponseSchema } from '@wegweiser/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';

import handler, { type VercelHandler, createHandler } from '#/vercel';
import { createTestApp, type TestApp } from '#test/test-app';

/**
 * A Node server around the handler. A failed request ends with 500, as on Vercel.
 *
 * @param handle - The handler under test.
 * @returns The server for supertest.
 */
function serve(handle: VercelHandler): Server {
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Node's request and response are streams
	async function respond(req: IncomingMessage, res: ServerResponse): Promise<void> {
		try {
			await handle(req, res);
		} catch {
			res.statusCode = 500;
			res.end();
		}
	}
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- as above
	return createServer((req, res) => {
		// oxlint-disable-next-line eslint/no-void -- `respond` catches its own errors
		void respond(req, res);
	});
}

describe(createHandler, () => {
	let app: TestApp | undefined;

	/**
	 * Starts the app under test and keeps it, so that the test can close it.
	 *
	 * @returns The initialized app.
	 */
	async function startApp(): Promise<TestApp> {
		app = await createTestApp();
		return app;
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('hands each request to the app under its own path', async () => {
		const res = await request(serve(createHandler(startApp))).get(API_PATHS.health);

		expect(res.status).toBe(200);
		expect(healthResponseSchema.parse(res.body)).toMatchObject({ status: 'ok', version: 'test' });
	});

	it('keeps the JSON 404 for unknown api paths', async () => {
		const res = await request(serve(createHandler(startApp))).get('/api/nope');

		expect(res.status).toBe(404);
		expect(res.body).toStrictEqual({ error: 'not_found' });
	});

	it('starts the app once for all requests, also for concurrent first ones', async () => {
		const start = vi.fn(startApp);
		const server = serve(createHandler(start));

		await Promise.all([request(server).get(API_PATHS.health), request(server).get('/api/nope')]);
		await request(server).get(API_PATHS.health);

		expect(start).toHaveBeenCalledOnce();
	});

	it('lets a failed start fail the request and starts again on the next one', async () => {
		const start = vi
			.fn<() => Promise<TestApp>>()
			.mockRejectedValueOnce(new Error('start failed'))
			.mockImplementation(startApp);
		const handle = createHandler(start);
		const failedRequest = new IncomingMessage(new Socket());

		await expect(handle(failedRequest, new ServerResponse(failedRequest))).rejects.toThrow(
			'start failed',
		);

		const res = await request(serve(handle)).get(API_PATHS.health);

		expect(res.status).toBe(200);
		expect(start).toHaveBeenCalledTimes(2);
	});
});

describe('the default export', () => {
	// Invented example values. Nothing listens on port 1, and no route below queries the database.
	const env = {
		DATABASE_URL: 'postgres://wegweiser:wegweiser@127.0.0.1:1/wegweiser',
		WEG_ADDRESS: 'Musterstraße 1, 12345 Musterstadt',
		WEG_CONTACT_EMAIL: 'beirat@example.org',
		WEG_LOGO_ALT: 'Logo der WEG Musterstraße 1',
	};

	beforeAll(() => {
		for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
	});

	afterAll(() => {
		vi.unstubAllEnvs();
	});

	it('starts the app from the environment, like main.ts', async () => {
		const res = await request(serve(handler)).get(API_PATHS.identity);

		expect(res.status).toBe(200);
		expect(identityResponseSchema.parse(res.body)).toStrictEqual({
			address: env.WEG_ADDRESS,
			contactEmail: env.WEG_CONTACT_EMAIL,
			logoAlt: env.WEG_LOGO_ALT,
		});
	});

	it('sets the security headers and the JSON 404', async () => {
		const res = await request(serve(handler)).get('/api/nope');

		expect(res.status).toBe(404);
		expect(res.body).toStrictEqual({ error: 'not_found' });
		expect(res.headers['x-content-type-options']).toBe('nosniff');
	});
});
