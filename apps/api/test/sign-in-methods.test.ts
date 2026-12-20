import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { accounts, twoFactors, users } from '#/db/schema';
import { findUserIdByEmail, loadPrincipalData } from '#/db/sign-in-methods';
import { createTestApp, type TestApp } from '#test/test-app';
import { createUser } from '#test/users';

const NO_METHODS = { passkeys: 0, password: false, sso: [], totp: false };

describe('sign-in method queries', () => {
	let app: TestApp | undefined;

	/**
	 * Starts the app and keeps it, so that the test can close it.
	 *
	 * @returns The app and its database.
	 */
	async function start(): Promise<{ current: TestApp; db: Db }> {
		const current = await createTestApp();
		app = current;
		return { current, db: current.get<Db>(DB) };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('reads the person and every sign-in method', async () => {
		const { current, db } = await start();
		const user = await createUser(current, {
			methods: ['passkey', 'password', 'totp', 'google'],
			name: 'Paula Probe',
			roles: ['board'],
		});

		await expect(loadPrincipalData(db, user.id)).resolves.toStrictEqual({
			deactivated: false,
			email: user.email,
			introductionVersion: 0,
			locale: 'de',
			methods: { passkeys: 1, password: true, sso: ['google'], totp: true },
			name: 'Paula Probe',
			roles: ['board'],
		});
	});

	it('reads a person without sign-in methods', async () => {
		const { current, db } = await start();
		const user = await createUser(current);

		await expect(loadPrincipalData(db, user.id)).resolves.toMatchObject({ methods: NO_METHODS });
	});

	it('lists roles and providers in their fixed order', async () => {
		const { current, db } = await start();
		const user = await createUser(current, { roles: ['admin', 'board'] });
		await db.insert(accounts).values([
			{ accountId: randomUUID(), providerId: 'microsoft', userId: user.id },
			{ accountId: randomUUID(), providerId: 'google', userId: user.id },
		]);

		await expect(loadPrincipalData(db, user.id)).resolves.toMatchObject({
			methods: { sso: ['google', 'microsoft'] },
			roles: ['board', 'admin'],
		});
	});

	it('counts an authenticator app only once it is verified and turned on', async () => {
		const { current, db } = await start();
		const user = await createUser(current, { methods: ['password', 'totp'] });

		// Better Auth writes `verified: false` when the app is added, before the first code.
		await db.update(twoFactors).set({ verified: false }).where(eq(twoFactors.userId, user.id));

		await expect(loadPrincipalData(db, user.id)).resolves.toMatchObject({
			methods: { password: true, totp: false },
		});

		// Without `two_factor_enabled`, Better Auth would not ask for the code at sign-in.
		await db.update(twoFactors).set({ verified: true }).where(eq(twoFactors.userId, user.id));
		await db.update(users).set({ twoFactorEnabled: false }).where(eq(users.id, user.id));

		await expect(loadPrincipalData(db, user.id)).resolves.toMatchObject({
			methods: { password: true, totp: false },
		});
	});

	it('reports a deactivated person', async () => {
		const { current, db } = await start();
		const user = await createUser(current, { deactivated: true, methods: ['passkey'] });

		await expect(loadPrincipalData(db, user.id)).resolves.toMatchObject({ deactivated: true });
	});

	it('answers null for an unknown person', async () => {
		const { db } = await start();

		await expect(loadPrincipalData(db, randomUUID())).resolves.toBeNull();
	});

	it('finds a person by e-mail address in any case', async () => {
		const { current, db } = await start();
		const user = await createUser(current, { email: 'max.muster@example.org' });

		await expect(findUserIdByEmail(db, 'Max.Muster@Example.org')).resolves.toBe(user.id);
		await expect(findUserIdByEmail(db, 'paula.probe@example.org')).resolves.toBeNull();
	});
});
