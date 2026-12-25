import { API_PATHS, invitationLinkResponseSchema } from '@wegweiser/shared';
import { eq } from 'drizzle-orm';
import type request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { notificationDeliveries, userRoles } from '#/db/schema';
import { findUserIdByEmail } from '#/db/sign-in-methods';
import type { MailSender } from '#/mail/mail-sender';
import { captureLogs } from '#test/logs';
import { failingMailSender, hangingMailSender } from '#test/mail-senders';
import { MemoryMailSender } from '#test/memory-mail-sender';
import { createMax, storedDeliveries } from '#test/notifications';
import { createTestApp, type TestApp } from '#test/test-app';
import { type SignedIn, signedIn, write } from '#test/users';

const PAULA = { email: 'paula@example.org', name: 'Paula Probe', roles: ['board'] };
// Far above the mail budget of the tests (200 ms), far below a mail service's own time limit.
const QUICK_MS = 2000;

/**
 * Changes a person's roles to Hausverwaltung.
 *
 * @param app - The app under test.
 * @param cookie - The session of an admin.
 * @param userId - The person.
 * @returns The status of the answer.
 */
async function changeRoles(app: TestApp, cookie: string, userId: string): Promise<number> {
	const res = await write(app, cookie, ['put', `${API_PATHS.users}/${userId}/roles`]).send({
		roles: ['property_management'],
	});
	return res.status;
}

/**
 * Runs something and measures it.
 *
 * @param run - What to run.
 * @returns How long it took, in milliseconds.
 */
async function durationOf(run: () => Promise<unknown>): Promise<number> {
	const start = performance.now();
	await run();
	return performance.now() - start;
}

/**
 * @param current - The app under test.
 * @param userId - The person.
 * @returns Their roles.
 */
async function rolesOf(current: TestApp, userId: string): Promise<unknown> {
	return current
		.get<Db>(DB)
		.select({ role: userRoles.role })
		.from(userRoles)
		.where(eq(userRoles.userId, userId));
}

/**
 * Invites Paula Probe.
 *
 * @param current - The app under test.
 * @param cookie - The session of an admin.
 * @returns The answer.
 */
async function invite(current: TestApp, cookie: string): Promise<request.Response> {
	return write(current, cookie, ['post', API_PATHS.users]).send(PAULA);
}

describe('mails right after a change', () => {
	let app: TestApp | undefined;

	/**
	 * Starts the app with the signed-in Admin Erika Beispiel.
	 *
	 * @param mailSender - The mail port; default: off.
	 * @returns The app and the admin.
	 */
	async function start(mailSender?: MailSender): Promise<{ app: TestApp; erika: SignedIn }> {
		app = await createTestApp(mailSender === undefined ? {} : { mailSender });
		return { app, erika: await signedIn(app, { name: 'Erika Beispiel' }) };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('sends at once in immediate mode', async () => {
		const sender = new MemoryMailSender();
		const { app: current, erika } = await start(sender);
		const max = await createMax(current, 'immediate');

		await expect(changeRoles(current, erika.cookie, max)).resolves.toBe(204);
		expect(sender.sent).toMatchObject([
			{
				kind: 'notification',
				subject: 'Deine Rollen in WEGweiser wurden geändert',
				to: 'max@example.org',
			},
		]);
		await expect(storedDeliveries(current)).resolves.toStrictEqual([
			{ attempts: 1, recipientId: max, status: 'sent' },
		]);

		const [delivery] = await current.get<Db>(DB).select().from(notificationDeliveries);

		expect(delivery.sentAt).toBeInstanceOf(Date);
	});

	it('leaves it for the digest in daily mode', async () => {
		const sender = new MemoryMailSender();
		const { app: current, erika } = await start(sender);
		const max = await createMax(current, 'daily');
		await changeRoles(current, erika.cookie, max);

		expect(sender.sent).toStrictEqual([]);
		await expect(storedDeliveries(current)).resolves.toStrictEqual([
			{ attempts: 0, recipientId: max, status: 'pending' },
		]);
	});

	it('skips it in off mode', async () => {
		const sender = new MemoryMailSender();
		const { app: current, erika } = await start(sender);
		const max = await createMax(current, 'off');
		await changeRoles(current, erika.cookie, max);

		expect(sender.sent).toStrictEqual([]);
		await expect(storedDeliveries(current)).resolves.toMatchObject([{ status: 'skipped' }]);
	});

	it.each([
		['hanging', hangingMailSender()],
		['failing', failingMailSender(500)],
	])('a %s mail service neither holds up nor undoes the change', async (_case, sender) => {
		const { app: current, erika } = await start(sender);
		const max = await createMax(current, 'immediate');
		captureLogs();
		const duration = await durationOf(async () => {
			await expect(changeRoles(current, erika.cookie, max)).resolves.toBe(204);
		});

		expect(duration).toBeLessThan(QUICK_MS);
		await expect(rolesOf(current, max)).resolves.toStrictEqual([{ role: 'property_management' }]);
		await expect(storedDeliveries(current)).resolves.toStrictEqual([
			{ attempts: 1, recipientId: max, status: 'pending' },
		]);
	});

	it('logs a failed mail with its status only', async () => {
		const { app: current, erika } = await start(failingMailSender(503));
		const max = await createMax(current, 'immediate');
		const logs = captureLogs();
		await changeRoles(current, erika.cookie, max);
		const text = logs();

		expect(text).toContain('Notification delivery failed (status 503)');
		expect(text).not.toContain('max@example.org');
	});

	it.each([
		['hanging', hangingMailSender(), 'none'],
		['failing', failingMailSender(503), '503'],
	])('an invitation survives a %s mail service', async (_case, sender, status) => {
		const { app: current, erika } = await start(sender);
		const logs = captureLogs();
		const duration = await durationOf(async () => {
			const res = await invite(current, erika.cookie);

			expect(res.status).toBe(201);
			expect(invitationLinkResponseSchema.parse(res.body)).toMatchObject({ mailSent: false });
		});

		expect(duration).toBeLessThan(QUICK_MS);
		expect(logs()).toContain(`Sending the access mail failed (status ${status})`);
		await expect(findUserIdByEmail(current.get<Db>(DB), PAULA.email)).resolves.not.toBeNull();
	});

	it('no access mail before the commit', async () => {
		const sender = new MemoryMailSender();
		const { app: current, erika } = await start(sender);
		await invite(current, erika.cookie);
		const again = await invite(current, erika.cookie);

		expect(again.status).toBe(409);
		expect(sender.sent).toHaveLength(1);
	});

	it.each(['immediate', 'daily'] as const)(
		'without a mail service nothing piles up (%s)',
		async (mode) => {
			const { app: current, erika } = await start();
			const max = await createMax(current, mode);
			await changeRoles(current, erika.cookie, max);

			await expect(storedDeliveries(current)).resolves.toMatchObject([{ status: 'skipped' }]);
		},
	);
});
