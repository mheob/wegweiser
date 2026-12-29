import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { setNotificationMode } from '#/db/notifications';
import { notifications } from '#/db/schema';
import { createUsersRepository } from '#/db/users-repository';
import type { MailSender } from '#/mail/mail-sender';
import { NotificationDispatcher } from '#/notifications/notification-dispatcher';
import { captureLogs } from '#test/logs';
import { failingMailSender } from '#test/mail-senders';
import { MemoryMailSender } from '#test/memory-mail-sender';
import { addWaiting, createMax, storedDeliveries } from '#test/notifications';
import { createTestApp, type TestApp } from '#test/test-app';
import { createUser } from '#test/users';

const NOW = new Date('2027-01-15T10:00:00Z');
const FIVE_MINUTES_AGO = new Date('2027-01-15T09:55:00Z');
const NOTHING = { failed: 0, sent: 0, skipped: 0 };

describe('retrying deliveries', () => {
	let app: TestApp | undefined;

	async function start(mailSender: MailSender): Promise<TestApp> {
		app = await createTestApp({ clock: { now: () => NOW }, mailSender });
		return app;
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('sends a waiting delivery', async () => {
		const sender = new MemoryMailSender();
		const current = await start(sender);
		const max = await createMax(current, 'immediate');
		await addWaiting(current, { attempts: 1, createdAt: FIVE_MINUTES_AGO, recipientId: max });

		await expect(current.get(NotificationDispatcher).retry()).resolves.toStrictEqual({
			...NOTHING,
			sent: 1,
		});
		expect(sender.sent).toHaveLength(1);
		await expect(storedDeliveries(current)).resolves.toMatchObject([
			{ attempts: 2, status: 'sent' },
		]);
	});

	it('gives up after five attempts', async () => {
		const current = await start(failingMailSender(503));
		const max = await createMax(current, 'immediate');
		await addWaiting(current, { attempts: 4, createdAt: FIVE_MINUTES_AGO, recipientId: max });
		captureLogs();
		const dispatcher = current.get(NotificationDispatcher);

		await expect(dispatcher.retry()).resolves.toStrictEqual({ ...NOTHING, failed: 1 });
		await expect(dispatcher.retry()).resolves.toStrictEqual(NOTHING);
		await expect(storedDeliveries(current)).resolves.toMatchObject([
			{ attempts: 5, status: 'failed' },
		]);
	});

	it.each(['immediate', 'daily'] as const)(
		'skips people deactivated after the notification was created (%s)',
		async (mode) => {
			const sender = new MemoryMailSender();
			const current = await start(sender);
			const max = await createMax(current, mode);
			await addWaiting(current, { createdAt: FIVE_MINUTES_AGO, recipientId: max });
			await createUsersRepository(current.get<Db>(DB)).setDeactivated(max, NOW);

			await expect(current.get(NotificationDispatcher).retry()).resolves.toStrictEqual({
				...NOTHING,
				skipped: 1,
			});
			expect(sender.sent).toStrictEqual([]);
			await expect(storedDeliveries(current)).resolves.toMatchObject([{ status: 'skipped' }]);
		},
	);

	it('sends one mail per person', async () => {
		const sender = new MemoryMailSender();
		const current = await start(sender);
		const max = await createMax(current, 'immediate');
		for (let index = 0; index < 3; index += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one after another, as changes come
			await addWaiting(current, { createdAt: FIVE_MINUTES_AGO, recipientId: max });
		}
		await current.get(NotificationDispatcher).retry();

		expect(sender.sent).toMatchObject([{ subject: 'WEGweiser: 3 Neuigkeiten' }]);
	});

	it.each([
		['waits for the due date', FIVE_MINUTES_AGO, new Date('2027-01-16T10:00:00Z')],
		[
			'leaves fresh deliveries to their request',
			new Date('2027-01-15T09:59:50Z'),
			new Date('2027-01-15T09:59:50Z'),
		],
	])('%s', async (_case, createdAt: Readonly<Date>, dueAt: Readonly<Date>) => {
		const current = await start(new MemoryMailSender());
		const max = await createMax(current, 'immediate');
		await addWaiting(current, { createdAt, dueAt, recipientId: max });

		await expect(current.get(NotificationDispatcher).retry()).resolves.toStrictEqual(NOTHING);
		await expect(storedDeliveries(current)).resolves.toMatchObject([{ status: 'pending' }]);
	});

	it('records a failed attempt for unreadable data and still sends to the others', async () => {
		const sender = new MemoryMailSender();
		const current = await start(sender);
		const db = current.get<Db>(DB);
		const max = await createMax(current, 'immediate');
		await addWaiting(current, { createdAt: FIVE_MINUTES_AGO, recipientId: max });
		await db.update(notifications).set({ data: {}, kind: 'task.due' });
		const { id: erika } = await createUser(current, {
			email: 'erika@example.org',
			name: 'Erika Beispiel',
		});
		await setNotificationMode(db, erika, 'immediate');
		await addWaiting(current, { createdAt: FIVE_MINUTES_AGO, recipientId: erika });
		captureLogs();

		await expect(current.get(NotificationDispatcher).retry()).resolves.toStrictEqual({
			...NOTHING,
			failed: 1,
			sent: 1,
		});
		expect(sender.sent).toMatchObject([{ to: 'erika@example.org' }]);
		await expect(storedDeliveries(current)).resolves.toStrictEqual(
			expect.arrayContaining([
				{ attempts: 1, recipientId: max, status: 'pending' },
				{ attempts: 1, recipientId: erika, status: 'sent' },
			]),
		);
	});

	it('leaves daily people to the digest until they switch to immediate', async () => {
		const sender = new MemoryMailSender();
		const current = await start(sender);
		const max = await createMax(current, 'daily');
		await addWaiting(current, { createdAt: FIVE_MINUTES_AGO, recipientId: max });
		const dispatcher = current.get(NotificationDispatcher);

		await expect(dispatcher.retry()).resolves.toStrictEqual(NOTHING);

		await setNotificationMode(current.get<Db>(DB), max, 'immediate');

		await expect(dispatcher.retry()).resolves.toStrictEqual({ ...NOTHING, sent: 1 });
		expect(sender.sent).toHaveLength(1);
	});
});
