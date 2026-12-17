import {
	API_PATHS,
	type SsoProvider,
	authOptionsResponseSchema,
	meResponseSchema,
} from '@wegweiser/shared';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import type { SsoConfig } from '#/config';
import { createTestApp, type TestApp } from '#test/test-app';
import { createUser, signInAs } from '#test/users';

// Invented values: no provider is called in these tests.
const CLIENT = { clientId: 'beispiel-client-id', clientSecret: 'beispiel-client-secret' };

describe('the signed-in person (GET /api/me)', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('describes the signed-in person', async () => {
		app = await createTestApp();
		const user = await createUser(app, {
			methods: ['passkey'],
			name: 'Erika Beispiel',
			roles: ['board'],
		});
		const cookie = await signInAs(app, user.id);
		const res = await request(app.getHttpServer()).get(API_PATHS.me).set('Cookie', cookie);

		expect(res.status).toBe(200);
		expect(meResponseSchema.parse(res.body)).toStrictEqual({
			email: user.email,
			formOfAddress: 'du',
			id: user.id,
			methods: { passkeys: 1, password: false, sso: [], totp: false },
			name: 'Erika Beispiel',
			permissions: ['amounts.read'],
			roles: ['board'],
			setupComplete: true,
		});
	});

	it('works during setup', async () => {
		app = await createTestApp();
		const user = await createUser(app);
		const cookie = await signInAs(app, user.id);
		const res = await request(app.getHttpServer()).get(API_PATHS.me).set('Cookie', cookie);

		expect(res.status).toBe(200);
		expect(meResponseSchema.parse(res.body)).toMatchObject({
			methods: { passkeys: 0, password: false, sso: [], totp: false },
			setupComplete: false,
		});
	});

	it('addresses the property management with Sie', async () => {
		app = await createTestApp();
		const user = await createUser(app, {
			methods: ['passkey'],
			name: 'Max Muster',
			roles: ['property_management'],
		});
		const cookie = await signInAs(app, user.id);
		const res = await request(app.getHttpServer()).get(API_PATHS.me).set('Cookie', cookie);

		expect(res.status).toBe(200);
		expect(meResponseSchema.parse(res.body)).toMatchObject({
			formOfAddress: 'Sie',
			permissions: ['amounts.read'],
			roles: ['property_management'],
		});
	});

	it('answers 401 without a session', async () => {
		app = await createTestApp();
		const res = await request(app.getHttpServer()).get(API_PATHS.me);

		expect(res.status).toBe(401);
		expect(res.body).toStrictEqual({ error: 'unauthenticated' });
	});
});

describe('the sign-in options (GET /api/auth-options)', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it.each<[string, SsoConfig, readonly SsoProvider[]]>([
		['none', {}, []],
		['google', { google: CLIENT }, ['google']],
		['microsoft', { microsoft: CLIENT }, ['microsoft']],
		['both', { google: CLIENT, microsoft: CLIENT }, ['google', 'microsoft']],
	])('lists only configured providers (%s)', async (_name, sso, expected) => {
		app = await createTestApp({ config: { sso } });
		// Without a session: the sign-in page asks before anyone is signed in.
		const res = await request(app.getHttpServer()).get(API_PATHS.authOptions);

		expect(res.status).toBe(200);
		expect(authOptionsResponseSchema.parse(res.body)).toStrictEqual({ sso: expected });
	});
});
