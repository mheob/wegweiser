import { API_PATHS, type NotificationMode } from '@wegweiser/shared';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { MemoryMailSender } from '#test/memory-mail-sender';
import { createTestApp, type TestApp } from '#test/test-app';
import { answerOf, signedIn, write } from '#test/users';

const SETTINGS = API_PATHS.notificationSettings;

/**
 * @param app - The app under test.
 * @param cookie - The session, or none.
 * @returns The status and body of `GET /api/me/notification-settings`.
 */
async function read(app: TestApp, cookie = ''): Promise<{ body: unknown; status: number }> {
	return answerOf(await request(app.getHttpServer()).get(SETTINGS).set('Cookie', cookie));
}

describe('notification settings (/api/me/notification-settings)', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('defaults to daily', async () => {
		app = await createTestApp();
		const max = await signedIn(app, { roles: ['board'] });

		await expect(read(app, max.cookie)).resolves.toStrictEqual({
			body: { email: 'daily', mailEnabled: false },
			status: 200,
		});
	});

	it('stores the choice, only for the person', async () => {
		app = await createTestApp();
		const max = await signedIn(app, { roles: ['board'] });
		const paula = await signedIn(app, { name: 'Paula Probe', roles: ['board'] });
		const modes: readonly NotificationMode[] = ['off', 'immediate'];
		for (const email of modes) {
			// oxlint-disable-next-line no-await-in-loop -- the second choice replaces the first
			await write(app, max.cookie, ['put', SETTINGS]).send({ email }).expect(204);
		}

		await expect(read(app, max.cookie)).resolves.toMatchObject({ body: { email: 'immediate' } });
		await expect(read(app, paula.cookie)).resolves.toMatchObject({ body: { email: 'daily' } });
	});

	it('reports whether mail is on', async () => {
		app = await createTestApp({ mailSender: new MemoryMailSender() });
		const max = await signedIn(app);

		await expect(read(app, max.cookie)).resolves.toMatchObject({ body: { mailEnabled: true } });
	});

	it('refuses an unknown mode', async () => {
		app = await createTestApp();
		const max = await signedIn(app);
		const res = await write(app, max.cookie, ['put', SETTINGS]).send({ email: 'weekly' });

		expect(answerOf(res)).toStrictEqual({ body: { error: 'invalid_request' }, status: 400 });
	});

	it('needs a session', async () => {
		app = await createTestApp();

		await expect(read(app)).resolves.toMatchObject({ status: 401 });
	});
});
