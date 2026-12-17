import { API_PATHS, identityResponseSchema } from '@wegweiser/shared';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { createTestApp, type TestApp } from '#test/test-app';
import { createUser, signInAs } from '#test/users';

/**
 * Reads the identity as a signed-in person whose setup is complete.
 *
 * @param app - The app under test.
 * @returns The response.
 */
async function getIdentity(app: TestApp): Promise<request.Response> {
	const user = await createUser(app, { methods: ['passkey'] });
	const cookie = await signInAs(app, user.id);
	return request(app.getHttpServer()).get(API_PATHS.identity).set('Cookie', cookie);
}

describe('identity (GET /api/identity)', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('serves the configured identity', async () => {
		app = await createTestApp();
		const res = await getIdentity(app);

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
		const res = await getIdentity(app);

		expect(res.body).toStrictEqual(identity);
	});

	// The address of the WEG stays behind sign-in.
	it('answers 401 without a session', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get(API_PATHS.identity);

		expect(res.status).toBe(401);
		expect(res.body).toStrictEqual({ error: 'unauthenticated' });
	});
});
