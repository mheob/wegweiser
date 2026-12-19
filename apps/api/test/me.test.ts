import {
	API_PATHS,
	type SsoProvider,
	authOptionsResponseSchema,
	meResponseSchema,
} from '@wegweiser/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import type { SsoConfig } from '#/config';
import { DB, type Db } from '#/db/client';
import { users } from '#/db/schema';
import { createTestApp, type TestApp } from '#test/test-app';
import { answerOf, createUser, signInAs, writeRequest } from '#test/users';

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
			id: user.id,
			locale: 'de',
			methods: { passkeys: 1, password: false, sso: [], totp: false },
			name: 'Erika Beispiel',
			permissions: ['amounts.read'],
			roles: ['board'],
			setupComplete: true,
		});
		expect(res.body).not.toHaveProperty('formOfAddress');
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

	it('sends no form of address to the property management either', async () => {
		app = await createTestApp();
		const user = await createUser(app, {
			methods: ['passkey'],
			name: 'Max Muster',
			roles: ['property_management'],
		});
		const cookie = await signInAs(app, user.id);
		const res = await request(app.getHttpServer()).get(API_PATHS.me).set('Cookie', cookie);

		expect(res.status).toBe(200);
		expect(res.body).not.toHaveProperty('formOfAddress');
		expect(meResponseSchema.parse(res.body)).toMatchObject({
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

/**
 * @param current - The app under test.
 * @param userId - The person.
 * @returns The language stored on the person's row.
 */
async function storedLocale(current: TestApp, userId: string): Promise<string | undefined> {
	const rows = await current
		.get<Db>(DB)
		.select({ locale: users.locale })
		.from(users)
		.where(eq(users.id, userId));
	return rows.at(0)?.locale;
}

describe('the language of the signed-in person', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('me answers the locale, German by default', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['passkey'] });
		const cookie = await signInAs(app, user.id);
		const res = await request(app.getHttpServer()).get(API_PATHS.me).set('Cookie', cookie);

		expect(res.status).toBe(200);
		expect(meResponseSchema.parse(res.body).locale).toBe('de');
	});

	it('stores a known language with PUT /api/me/locale', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['passkey'] });
		const cookie = await signInAs(app, user.id);
		const res = await writeRequest(app, 'put', API_PATHS.meLocale)
			.set('Cookie', cookie)
			.send({ locale: 'en' });
		const after = await request(app.getHttpServer()).get(API_PATHS.me).set('Cookie', cookie);

		expect(answerOf(res)).toStrictEqual({ body: {}, status: 204 });
		expect(meResponseSchema.parse(after.body).locale).toBe('en');
		await expect(storedLocale(app, user.id)).resolves.toBe('en');
	});

	it.each([{ locale: 'xx' }, { locale: '' }, { locale: 7 }, {}])(
		'refuses an unknown language (%j)',
		async (body: Readonly<Record<string, unknown>>) => {
			app = await createTestApp();
			const user = await createUser(app, { methods: ['passkey'] });
			const cookie = await signInAs(app, user.id);
			const res = await writeRequest(app, 'put', API_PATHS.meLocale)
				.set('Cookie', cookie)
				.send(body);

			expect(answerOf(res)).toStrictEqual({ body: { error: 'invalid_request' }, status: 400 });
			await expect(storedLocale(app, user.id)).resolves.toBe('de');
		},
	);

	it('needs a session', async () => {
		app = await createTestApp();
		const res = await writeRequest(app, 'put', API_PATHS.meLocale).send({ locale: 'en' });

		expect(answerOf(res)).toStrictEqual({ body: { error: 'unauthenticated' }, status: 401 });
	});

	it('works for a person whose setup is open', async () => {
		app = await createTestApp();
		const user = await createUser(app);
		const cookie = await signInAs(app, user.id);
		const res = await writeRequest(app, 'put', API_PATHS.meLocale)
			.set('Cookie', cookie)
			.send({ locale: 'en' });

		expect(res.status).toBe(204);
		await expect(storedLocale(app, user.id)).resolves.toBe('en');
	});

	it('refuses a write without the right Origin', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['passkey'] });
		const cookie = await signInAs(app, user.id);
		const res = await request(app.getHttpServer())
			.put(API_PATHS.meLocale)
			.set('Cookie', cookie)
			.set('Origin', 'https://evil.example')
			.send({ locale: 'en' });

		expect(answerOf(res)).toStrictEqual({ body: { error: 'forbidden' }, status: 403 });
		await expect(storedLocale(app, user.id)).resolves.toBe('de');
	});

	it('changes only the signed-in person', async () => {
		app = await createTestApp();
		const user = await createUser(app, { methods: ['passkey'] });
		const other = await createUser(app, { methods: ['passkey'] });
		const cookie = await signInAs(app, user.id);
		await writeRequest(app, 'put', API_PATHS.meLocale).set('Cookie', cookie).send({ locale: 'en' });

		await expect(storedLocale(app, other.id)).resolves.toBe('de');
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
