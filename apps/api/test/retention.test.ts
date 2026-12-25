import { randomUUID } from 'node:crypto';

import { AUTO_ANONYMIZE_REASON } from '@wegweiser/shared';
import { desc, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import {
	auditEntries,
	invitations,
	jobLeases,
	jobRuns,
	notificationDeliveries,
	notificationDigests,
	notifications,
	sessions,
	users,
	verifications,
} from '#/db/schema';
import { RetentionService } from '#/retention/retention.service';
import { addWaiting } from '#test/notifications';
import { createTestApp, type TestApp } from '#test/test-app';
import { createUser } from '#test/users';

const NOW = new Date('2027-06-01T03:00:00Z');
const DAY_MS = 86_400_000;
const NOTHING = {
	deactivatedPeople: 0,
	expiredSignInData: 0,
	invitations: 0,
	jobRuns: 0,
	notificationDigests: 0,
	notifications: 0,
};

/** The times of an invitation, in days before now. */
interface LinkTimes {
	readonly expired?: number;
	readonly revoked?: number;
	readonly used?: number;
}

/**
 * @param days - A number of days; negative for the future.
 * @returns That long before `NOW`.
 */
function daysAgo(days: number): Date {
	return new Date(NOW.getTime() - days * DAY_MS);
}

/**
 * Adds an invitation whose token hash is its name.
 *
 * @param db - The database.
 * @param link - The person and the name.
 * @param link.name - The name.
 * @param link.userId - The person.
 * @param times - What happened to it; default: open and valid.
 */
async function addLink(
	db: Db,
	link: { readonly name: string; readonly userId: string },
	times: LinkTimes,
): Promise<void> {
	const { expired = -1, revoked, used } = times;
	await db.insert(invitations).values({
		expiresAt: daysAgo(expired),
		purpose: 'invite',
		revokedAt: revoked === undefined ? null : daysAgo(revoked),
		tokenHash: link.name,
		usedAt: used === undefined ? null : daysAgo(used),
		userId: link.userId,
	});
}

/**
 * Creates a person who was deactivated at a time.
 *
 * @param app - The app under test.
 * @param deactivatedAt - The time.
 * @returns The person's id.
 */
async function createDeactivated(app: TestApp, deactivatedAt: string): Promise<string> {
	const { id } = await createUser(app);
	await app
		.get<Db>(DB)
		.update(users)
		.set({ deactivatedAt: new Date(deactivatedAt) })
		.where(eq(users.id, id));
	return id;
}

describe('retention', () => {
	let app: TestApp | undefined;

	async function start(): Promise<{ app: TestApp; db: Db; retention: RetentionService }> {
		app = await createTestApp({ clock: { now: () => NOW } });
		return { app, db: app.get<Db>(DB), retention: app.get(RetentionService) };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('deletes old finished notifications', async () => {
		const { app: current, db, retention } = await start();
		const { id: recipientId } = await createUser(current);
		await addWaiting(current, { createdAt: daysAgo(91), recipientId });
		await addWaiting(current, { createdAt: daysAgo(89), recipientId });
		await db.update(notificationDeliveries).set({ status: 'sent' });
		await addWaiting(current, { createdAt: daysAgo(91.5), recipientId });

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, notifications: 1 });

		const left = await db
			.select({ createdAt: notifications.createdAt })
			.from(notifications)
			.orderBy(notifications.createdAt);

		expect(left).toStrictEqual([{ createdAt: daysAgo(91.5) }, { createdAt: daysAgo(89) }]);
		await expect(db.$count(notificationDeliveries)).resolves.toBe(2);
	});

	it('deletes old digest claims', async () => {
		const { app: current, db, retention } = await start();
		const { id: userId } = await createUser(current);
		await db.insert(notificationDigests).values([
			{ createdAt: daysAgo(91), localDate: '2027-03-02', userId },
			{ createdAt: daysAgo(89), localDate: '2027-03-04', userId },
		]);

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, notificationDigests: 1 });
		await expect(
			db.select({ localDate: notificationDigests.localDate }).from(notificationDigests),
		).resolves.toStrictEqual([{ localDate: '2027-03-04' }]);
	});

	it('deletes old invitations', async () => {
		const { app: current, db, retention } = await start();
		const { id: userId } = await createUser(current);
		await addLink(db, { name: 'used-31', userId }, { used: 31 });
		await addLink(db, { name: 'revoked-31', userId }, { revoked: 31 });
		await addLink(db, { name: 'expired-31', userId }, { expired: 31 });
		await addLink(db, { name: 'used-29', userId }, { used: 29 });
		await addLink(db, { name: 'open', userId }, {});

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, invitations: 3 });
		await expect(
			db.select({ name: invitations.tokenHash }).from(invitations).orderBy(invitations.tokenHash),
		).resolves.toStrictEqual([{ name: 'open' }, { name: 'used-29' }]);
	});

	it('deletes expired sign-in data', async () => {
		const { app: current, db, retention } = await start();
		const { id: userId } = await createUser(current);
		await db.insert(sessions).values([
			{ expiresAt: daysAgo(2), token: 'alt', updatedAt: daysAgo(2), userId },
			{ expiresAt: daysAgo(-1), token: 'neu', updatedAt: daysAgo(0), userId },
		]);
		await db.insert(verifications).values([
			{ expiresAt: daysAgo(2), identifier: 'alt', value: 'x' },
			{ expiresAt: daysAgo(-1), identifier: 'neu', value: 'x' },
		]);

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, expiredSignInData: 2 });
		await expect(db.select({ token: sessions.token }).from(sessions)).resolves.toStrictEqual([
			{ token: 'neu' },
		]);
		await expect(
			db.select({ identifier: verifications.identifier }).from(verifications),
		).resolves.toStrictEqual([{ identifier: 'neu' }]);
	});

	it('anonymizes people deactivated more than three years ago', async () => {
		const { app: current, db, retention } = await start();
		const old = await createDeactivated(current, '2024-05-31T12:00:00Z');
		await createDeactivated(current, '2024-06-02T12:00:00Z');
		await createUser(current);

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, deactivatedPeople: 1 });
		await expect(
			db.select({ id: users.id }).from(users).where(eq(users.name, '[anonymized]')),
		).resolves.toStrictEqual([{ id: old }]);

		const [entry] = await db.select().from(auditEntries).orderBy(desc(auditEntries.id));

		expect(entry).toMatchObject({
			action: 'user.anonymized',
			actorId: null,
			reason: AUTO_ANONYMIZE_REASON,
			subjectId: old,
		});
	});

	it('deletes job runs older than 90 days and keeps leases', async () => {
		const { db, retention } = await start();
		const run = { job: 'retention', status: 'succeeded', trigger: 'http' } as const;
		await db.insert(jobRuns).values([
			{ ...run, startedAt: daysAgo(91) },
			{ ...run, startedAt: daysAgo(89) },
		]);
		await db
			.insert(jobLeases)
			.values({ expiresAt: daysAgo(200), holder: randomUUID(), job: 'retention' });

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, jobRuns: 1 });
		await expect(db.select({ at: jobRuns.startedAt }).from(jobRuns)).resolves.toStrictEqual([
			{ at: daysAgo(89) },
		]);
		await expect(db.$count(jobLeases)).resolves.toBe(1);
	});

	it('never touches the history, and a second run finds nothing', async () => {
		const { app: current, db, retention } = await start();
		await createDeactivated(current, '2020-01-01T12:00:00Z');
		await createDeactivated(current, '2020-01-02T12:00:00Z');
		await retention.run();

		await expect(db.$count(auditEntries)).resolves.toBe(2);
		await expect(retention.run()).resolves.toStrictEqual(NOTHING);
		await expect(db.$count(auditEntries)).resolves.toBe(2);
	});
});
