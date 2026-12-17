import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { SECURITY_HEADERS } from '#/security-headers';
import { createTestApp, type TestApp } from '#test/test-app';

describe('the security headers', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	// The app and Vercel's CDN send these; the other tests read them from the constant, so only this
	// test notices a changed value.
	it('pins the headers and their values', () => {
		expect(SECURITY_HEADERS).toStrictEqual({
			'Cross-Origin-Opener-Policy': 'same-origin',
			'Cross-Origin-Resource-Policy': 'same-origin',
			'Referrer-Policy': 'strict-origin-when-cross-origin',
			'Strict-Transport-Security': 'max-age=63072000',
			'X-Content-Type-Options': 'nosniff',
			'X-Frame-Options': 'DENY',
			'X-Robots-Tag': 'noindex, nofollow',
		});
	});

	// helmet's own HSTS would add `includeSubDomains`; the public site `weg-ths.de` comes later.
	it('sends exactly one HSTS value', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get('/api/health');

		expect(res.headers['strict-transport-security']).toBe('max-age=63072000');
	});

	it('never caches api answers', async () => {
		app = await createTestApp();
		const health = await request(app.getHttpServer()).get('/api/health');
		const missing = await request(app.getHttpServer()).get('/api/nope');

		expect(health.headers['cache-control']).toBe('no-store');
		expect(missing.status).toBe(404);
		expect(missing.headers['cache-control']).toBe('no-store');
	});

	it('sends no CORS headers', async () => {
		app = await createTestApp();
		const origin = 'https://evil.example';
		const simple = await request(app.getHttpServer()).get('/api/health').set('Origin', origin);
		const preflight = await request(app.getHttpServer())
			.options('/api/health')
			.set('Origin', origin)
			.set('Access-Control-Request-Method', 'GET');

		expect(simple.headers['access-control-allow-origin']).toBeUndefined();
		expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
	});

	it('does not name the framework', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get('/api/health');

		expect(res.headers['x-powered-by']).toBeUndefined();
	});
});
