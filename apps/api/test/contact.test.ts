import { API_PATHS, contactResponseSchema } from '@wegweiser/shared';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { createTestApp, type TestApp } from '#test/test-app';

describe('contact (GET /api/contact)', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	// Public: the signed-out help shows the contact address.
	it('serves only the contact address without a session', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get(API_PATHS.contact);

		expect(res.status).toBe(200);
		// Asserted on the raw body: `parse` would drop an extra key such as the address.
		expect(res.body).toStrictEqual({ contactEmail: 'beirat@example.org' });
		expect(contactResponseSchema.parse(res.body)).toStrictEqual(res.body);
	});

	it('serves an overridden address', async () => {
		app = await createTestApp({
			config: { identity: { address: 'Beispielweg 2', contactEmail: 'a@example.org' } },
		});
		const res = await request(app.getHttpServer()).get(API_PATHS.contact);

		expect(res.body).toStrictEqual({ contactEmail: 'a@example.org' });
	});

	it('is not cached', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get(API_PATHS.contact);

		expect(res.headers['cache-control']).toContain('no-store');
	});

	// The origin guard has its own tests (`origin-guard.test.ts`); here: the route offers no write.
	it('has no write route', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer())
			.post(API_PATHS.contact)
			.set('Sec-Fetch-Site', 'same-origin');

		expect(res.status).toBe(404);
	});

	// The address of the WEG stays behind sign-in.
	it('leaves the identity behind the sign-in', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get(API_PATHS.identity);

		expect(res.status).toBe(401);
	});
});
