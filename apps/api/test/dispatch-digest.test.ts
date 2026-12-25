import type { NotificationMode } from '@wegweiser/shared';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { MailSender, OutgoingMail } from '#/mail/mail-sender';
import { NotificationDispatcher } from '#/notifications/notification-dispatcher';
import { captureLogs } from '#test/logs';
import { failingMailSender } from '#test/mail-senders';
import { MemoryMailSender } from '#test/memory-mail-sender';
import { addWaiting, createMax, storedDeliveries } from '#test/notifications';
import { createTestApp, type TestApp } from '#test/test-app';

const HOUR_MS = 3_600_000;
const NOTHING = { failed: 0, sent: 0, skipped: 0 };

/** The app at a time the test moves, with a mail service the test replaces. */
interface Digest {
	readonly app: TestApp;
	readonly sent: readonly OutgoingMail[];
	/** Runs the digest at this time. */
	readonly runAt: (time: string) => Promise<unknown>;
	readonly useSender: (sender: MailSender) => void;
	readonly max: string;
}

describe('the daily digest', () => {
	let app: TestApp | undefined;

	/**
	 * Starts the app with Max, for whom two notifications wait.
	 *
	 * @param firstRun - The time of the first run; both came in the evening before.
	 * @param mode - His mode.
	 * @returns The app.
	 */
	async function start(firstRun: string, mode: NotificationMode = 'daily'): Promise<Digest> {
		const memory = new MemoryMailSender();
		const state: { now: Date; sender: MailSender } = { now: new Date(firstRun), sender: memory };
		const mailSender: MailSender = {
			enabled: true,
			send: async (mail, options) => state.sender.send(mail, options),
		};
		const current = await createTestApp({ clock: { now: () => state.now }, mailSender });
		app = current;
		const max = await createMax(current, mode);
		const createdAt = new Date(state.now.getTime() - 10 * HOUR_MS);
		await addWaiting(current, { createdAt, recipientId: max });
		await addWaiting(current, { createdAt, recipientId: max });
		return {
			app: current,
			max,
			async runAt(time) {
				state.now = new Date(time);
				return current.get(NotificationDispatcher).digest();
			},
			sent: memory.sent,
			useSender(sender) {
				state.sender = sender;
			},
		};
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('sends nothing before 7 in Berlin', async () => {
		const digest = await start('2027-01-15T05:00:00Z');

		await expect(digest.runAt('2027-01-15T05:00:00Z')).resolves.toStrictEqual(NOTHING);
		expect(digest.sent).toStrictEqual([]);
	});

	it('sends at 7 in winter', async () => {
		const digest = await start('2027-01-15T06:00:00Z');

		await expect(digest.runAt('2027-01-15T06:00:00Z')).resolves.toStrictEqual({
			...NOTHING,
			sent: 2,
		});
		expect(digest.sent).toMatchObject([
			{ kind: 'digest', subject: 'WEGweiser: Zusammenfassung vom 15.01.2027' },
		]);
		await expect(storedDeliveries(digest.app)).resolves.toMatchObject([
			{ status: 'sent' },
			{ status: 'sent' },
		]);
	});

	it('sends at 7 in summer, once', async () => {
		const digest = await start('2027-07-15T05:00:00Z');
		await digest.runAt('2027-07-15T05:00:00Z');
		await digest.runAt('2027-07-15T06:00:00Z');

		expect(digest.sent).toHaveLength(1);
	});

	it('keeps 7 on the day summer time starts', async () => {
		const digest = await start('2027-03-28T05:00:00Z');
		await digest.runAt('2027-03-28T05:00:00Z');

		expect(digest.sent).toHaveLength(1);
	});

	it('keeps 7 on the day summer time ends', async () => {
		const digest = await start('2027-10-31T05:00:00Z');
		await digest.runAt('2027-10-31T05:00:00Z');

		expect(digest.sent).toHaveLength(0);

		await digest.runAt('2027-10-31T06:00:00Z');

		expect(digest.sent).toHaveLength(1);
	});

	it('a doubled run sends one digest', async () => {
		const digest = await start('2027-01-15T06:00:00Z');
		await Promise.all([digest.runAt('2027-01-15T06:00:00Z'), digest.runAt('2027-01-15T06:00:00Z')]);

		expect(digest.sent).toHaveLength(1);
	});

	it('sends no empty digest', async () => {
		const digest = await start('2027-01-15T06:00:00Z');
		await digest.runAt('2027-01-15T06:00:00Z');
		await digest.runAt('2027-01-16T06:00:00Z');

		expect(digest.sent).toHaveLength(1);
	});

	it('keeps later items for tomorrow', async () => {
		const digest = await start('2027-07-15T06:00:00Z');
		const later = new Date('2027-07-15T05:30:00Z');
		await addWaiting(digest.app, { createdAt: later, recipientId: digest.max });

		await expect(digest.runAt('2027-07-15T06:00:00Z')).resolves.toMatchObject({ sent: 2 });
		await expect(storedDeliveries(digest.app)).resolves.toMatchObject([
			{ status: 'sent' },
			{ status: 'sent' },
			{ status: 'pending' },
		]);

		await digest.runAt('2027-07-16T05:00:00Z');

		expect(digest.sent).toHaveLength(2);
	});

	it('only later items use up no digest of the day', async () => {
		const digest = await start('2027-07-15T06:00:00Z');
		await digest.runAt('2027-07-15T06:00:00Z');
		await addWaiting(digest.app, {
			createdAt: new Date('2027-07-16T05:30:00Z'),
			recipientId: digest.max,
		});

		await expect(digest.runAt('2027-07-16T06:00:00Z')).resolves.toStrictEqual(NOTHING);
	});

	it('tries a failed digest again the same day', async () => {
		const digest = await start('2027-07-15T05:00:00Z');
		captureLogs();
		digest.useSender(failingMailSender(503));

		await expect(digest.runAt('2027-07-15T05:00:00Z')).resolves.toStrictEqual({
			...NOTHING,
			failed: 2,
		});

		const working = new MemoryMailSender();
		digest.useSender(working);
		await digest.runAt('2027-07-15T06:00:00Z');

		expect(working.sent).toHaveLength(1);
	});

	it.each(['immediate', 'off'] as const)('leaves %s people alone', async (mode) => {
		const digest = await start('2027-01-15T06:00:00Z', mode);

		await expect(digest.runAt('2027-01-15T06:00:00Z')).resolves.toStrictEqual(NOTHING);
		expect(digest.sent).toStrictEqual([]);
		await expect(storedDeliveries(digest.app)).resolves.toMatchObject([
			{ status: 'pending' },
			{ status: 'pending' },
		]);
	});
});
