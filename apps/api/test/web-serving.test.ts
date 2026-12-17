import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';

import { SECURITY_HEADERS } from '#/security-headers';
import { createTestApp, type TestApp } from '#test/test-app';

describe('web app serving (WEB_DIST_DIR)', () => {
	let webDistDir: string;
	let app: TestApp | undefined;

	beforeAll(async () => {
		// A stand-in for the Angular `browser` output.
		webDistDir = await mkdtemp(path.join(tmpdir(), 'wegweiser-web-'));
		await writeFile(
			path.join(webDistDir, 'index.html'),
			'<!doctype html><html><body><p>web-marker</p></body></html>',
		);
		await writeFile(path.join(webDistDir, 'app.js'), 'console.log("app");');
		await writeFile(path.join(webDistDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
	});

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	afterAll(async () => {
		await rm(webDistDir, { force: true, recursive: true });
	});

	it('serves index.html for a deep link', async () => {
		app = await createTestApp({ config: { webDistDir } });
		const res = await request(app.getHttpServer()).get('/einstellungen');

		expect(res.status).toBe(200);
		expect(res.headers['content-type']).toContain('text/html');
		expect(res.text).toContain('web-marker');
	});

	it('serves static files', async () => {
		app = await createTestApp({ config: { webDistDir } });
		const res = await request(app.getHttpServer()).get('/app.js');

		expect(res.status).toBe(200);
	});

	it('serves robots.txt that disallows everything', async () => {
		app = await createTestApp({ config: { webDistDir } });
		const res = await request(app.getHttpServer()).get('/robots.txt');

		expect(res.status).toBe(200);
		expect(res.text).toContain('Disallow: /');
	});

	it.each(Object.entries(SECURITY_HEADERS))(
		'sends %s: %s with a static file too',
		async (name, value) => {
			app = await createTestApp({ config: { webDistDir } });
			const res = await request(app.getHttpServer()).get('/app.js');

			expect(res.status).toBe(200);
			expect(res.headers[name.toLowerCase()]).toBe(value);
		},
	);

	it('keeps the JSON 404 for unknown api paths', async () => {
		app = await createTestApp({ config: { webDistDir } });
		const res = await request(app.getHttpServer()).get('/api/nope');

		expect(res.status).toBe(404);
		expect(res.body).toStrictEqual({ error: 'not_found' });
	});

	it('sends security headers with static files', async () => {
		app = await createTestApp({ config: { webDistDir } });
		const res = await request(app.getHttpServer()).get('/');

		// The 200 makes sure the header comes with the served file, not with the JSON 404.
		expect(res.status).toBe(200);
		expect(res.headers['x-content-type-options']).toBe('nosniff');
	});

	// Vercel's CDN sends the same headers with the web build (the routes of our build output).
	it.each(Object.entries(SECURITY_HEADERS))(
		'sends %s: %s with the web build',
		async (name, value) => {
			app = await createTestApp({ config: { webDistDir } });
			const res = await request(app.getHttpServer()).get('/');

			expect(res.status).toBe(200);
			expect(res.headers[name.toLowerCase()]).toBe(value);
		},
	);

	it('serves no files without WEB_DIST_DIR', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get('/');

		expect(res.status).toBe(404);
		expect(res.body).toStrictEqual({ error: 'not_found' });
	});
});
