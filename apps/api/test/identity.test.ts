import { API_PATHS, identityResponseSchema } from '@wegweiser/shared';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { createTestApp, type TestApp } from '#test/test-app';

describe('identity (GET /api/identity)', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('serves the configured identity', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get(API_PATHS.identity);

		expect(res.status).toBe(200);
		expect(identityResponseSchema.parse(res.body)).toStrictEqual({
			address: 'Musterstraße 1, 12345 Musterstadt',
			contactEmail: 'beirat@example.org',
			logoAlt: 'Logo der WEG Musterstraße 1',
		});
	});

	it('serves overridden values', async () => {
		const identity = { address: 'Beispielweg 2', contactEmail: 'a@example.org', logoAlt: 'Alt' };
		app = await createTestApp({ config: { identity } });
		const res = await request(app.getHttpServer()).get(API_PATHS.identity);

		expect(res.body).toStrictEqual(identity);
	});
});
