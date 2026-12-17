import { Logger } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { ProbeController } from '#test/probe.controller';
import { createTestApp, type TestApp } from '#test/test-app';
import { writeRequest } from '#test/users';

describe('error responses', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('answers unknown api paths with a JSON 404', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get('/api/does-not-exist');

		expect(res.status).toBe(404);
		expect(res.headers['content-type']).toContain('application/json');
		expect(res.body).toStrictEqual({ error: 'not_found' });
	});

	it('rejects an invalid body with a JSON 400', async () => {
		app = await createTestApp({ controllers: [ProbeController] });
		const res = await writeRequest(app, 'post', '/api/probe/echo').send({ name: '' });

		expect(res.status).toBe(400);
		expect(res.body).toStrictEqual({ error: 'invalid_request' });
	});

	it('rejects malformed JSON with a JSON 400', async () => {
		app = await createTestApp({ controllers: [ProbeController] });
		const res = await writeRequest(app, 'post', '/api/probe/echo')
			.set('content-type', 'application/json')
			.send('{"name":');

		expect(res.status).toBe(400);
		expect(res.body).toStrictEqual({ error: 'invalid_request' });
	});

	it('accepts a valid body', async () => {
		app = await createTestApp({ controllers: [ProbeController] });
		const res = await writeRequest(app, 'post', '/api/probe/echo').send({ name: 'Beispiel' });

		expect(res.status).toBe(201);
		expect(res.body).toStrictEqual({ name: 'Beispiel' });
	});

	it.each([
		['/api/probe/unauthorized', 401, 'unauthenticated'],
		['/api/probe/forbidden', 403, 'forbidden'],
	])('answers a plain error at %s with its code', async (path, status, error) => {
		app = await createTestApp({ controllers: [ProbeController] });
		const res = await request(app.getHttpServer()).get(path);

		expect(res.status).toBe(status);
		expect(res.body).toStrictEqual({ error });
	});

	it('hides internal errors', async () => {
		const logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {
			// The filter logs the error; the spy keeps the test output clean.
		});
		app = await createTestApp({ controllers: [ProbeController] });
		const res = await request(app.getHttpServer()).get('/api/probe/fail');

		expect(res.status).toBe(500);
		expect(res.body).toStrictEqual({ error: 'internal_error' });
		expect(res.text).not.toContain('boom');
		expect(logError).toHaveBeenCalledOnce();
	});
});
