import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

import { SECURITY_HEADERS } from '#/security-headers';
import {
	CONTENT_SECURITY_POLICY,
	CSP_DIRECTIVES,
	PERMISSIONS_POLICY,
} from '#/security/content-security-policy';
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
			'Content-Security-Policy': CONTENT_SECURITY_POLICY,
			'Cross-Origin-Opener-Policy': 'same-origin',
			'Cross-Origin-Resource-Policy': 'same-origin',
			'Permissions-Policy': PERMISSIONS_POLICY,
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

	it('pins the policy and the permissions policy', () => {
		expect(CONTENT_SECURITY_POLICY).toBe(
			[
				"base-uri 'self'",
				"connect-src 'self' https://vercel.com/api/blob/",
				"default-src 'self'",
				"font-src 'self'",
				"form-action 'self'",
				"frame-ancestors 'none'",
				"img-src 'self'",
				"object-src 'none'",
				"require-trusted-types-for 'script'",
				"script-src 'self'",
				"style-src 'self' 'unsafe-inline'",
				'trusted-types angular angular#bundler ProseMirrorClipboard',
			].join('; '),
		);
		expect(PERMISSIONS_POLICY).toBe(
			'camera=(), microphone=(), geolocation=(), payment=(), publickey-credentials-create=(self), publickey-credentials-get=(self)',
		);
	});

	it('allows no inline script', () => {
		expect(CSP_DIRECTIVES['script-src']).toStrictEqual(["'self'"]);
	});

	it('sends the policy on api responses', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get('/api/health');

		expect(res.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
	});

	it('sends the policy on the app and static files', async () => {
		const webDistDir = await mkdtemp(path.join(tmpdir(), 'wegweiser-csp-'));
		try {
			await writeFile(path.join(webDistDir, 'index.html'), '<!doctype html><p>x</p>');
			await writeFile(path.join(webDistDir, 'app.js'), 'console.log("app");');
			app = await createTestApp({ config: { webDistDir } });
			const index = await request(app.getHttpServer()).get('/');
			const script = await request(app.getHttpServer()).get('/app.js');

			expect(index.status).toBe(200);
			expect(index.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
			expect(script.status).toBe(200);
			expect(script.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
		} finally {
			await app?.close();
			app = undefined;
			await rm(webDistDir, { force: true, recursive: true });
		}
	});

	it('sends the permissions policy', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get('/api/health');

		expect(res.headers['permissions-policy']).toBe(PERMISSIONS_POLICY);
	});

	// The dev server cannot import the constant, so `angular.json` repeats it as a report-only header.
	it('matches the report-only policy of the Angular dev server', async () => {
		const file = new URL('../../web/angular.json', import.meta.url);
		const headers = z.record(z.string(), z.string());
		const serve = z.object({ options: z.object({ headers }) });
		const architect = z.object({ serve });
		const web = z.object({ architect });
		const config = z
			.object({ projects: z.object({ web }) })
			.parse(JSON.parse(await readFile(file, 'utf8')));

		expect(config.projects.web.architect.serve.options.headers).toStrictEqual({
			'Content-Security-Policy-Report-Only': CONTENT_SECURITY_POLICY,
		});
	});
});
