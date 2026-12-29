import { API_PATHS, auditListResponseSchema, personListResponseSchema } from '@wegweiser/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { appendAudit } from '#/db/audit';
import { DB, type Db } from '#/db/client';
import { createInvitationsRepository } from '#/db/invitations-repository';
import { notify, setNotificationMode } from '#/db/notifications';
import {
	accounts,
	invitations,
	notificationSettings,
	notifications,
	passkeys,
	projectPersonLevels,
	projects,
	sessions,
	twoFactors,
	userRoles,
	users,
} from '#/db/schema';
import { createTestApp, type TestApp } from '#test/test-app';
import { type SignedIn, answerOf, createUser, signedIn, write } from '#test/users';

const USERS = API_PATHS.users;
const REASON = 'Löschantrag vom 03.02.2027';
const PAULA_EMAIL = 'paula@example.org';
const TOMORROW = new Date(Date.now() + 86_400_000);

/**
 * Creates Paula Probe with something in every table that is about her, and deactivates her in the
 * database only, so that nothing is cleaned up before.
 *
 * @param app - The app under test.
 * @returns Her id.
 */
async function createPaula(app: TestApp): Promise<string> {
	const db = app.get<Db>(DB);
	const { id } = await signedIn(app, {
		email: PAULA_EMAIL,
		methods: ['passkey', 'password', 'totp', 'google'],
		name: 'Paula Probe',
		roles: ['board'],
	});
	await setNotificationMode(db, id, 'immediate');
	await notify(db, {
		actorId: null,
		data: { roles: ['board'] },
		kind: 'roles.changed',
		now: new Date(),
		recipients: [id],
		subject: { id, type: 'user' },
	});
	await createInvitationsRepository(db).create({
		createdBy: null,
		expiresAt: TOMORROW,
		purpose: 'invite',
		tokenHash: 'beispiel-hash',
		userId: id,
	});
	const [project] = await db
		.insert(projects)
		.values({ createdBy: id, name: 'Beispielprojekt' })
		.returning({ id: projects.id });
	await db.insert(projectPersonLevels).values({ level: 'read', projectId: project.id, userId: id });
	await db
		.update(users)
		.set({ deactivatedAt: new Date(), image: 'https://example.org/paula.png' })
		.where(eq(users.id, id));
	return id;
}

/**
 * @param db - The database.
 * @param userId - A person.
 * @returns How many rows about the person each table holds.
 */
async function rowsAbout(db: Db, userId: string): Promise<Record<string, number>> {
	return {
		accounts: await db.$count(accounts, eq(accounts.userId, userId)),
		invitations: await db.$count(invitations, eq(invitations.userId, userId)),
		notificationSettings: await db.$count(
			notificationSettings,
			eq(notificationSettings.userId, userId),
		),
		notifications: await db.$count(notifications, eq(notifications.recipientId, userId)),
		passkeys: await db.$count(passkeys, eq(passkeys.userId, userId)),
		projectPersonLevels: await db.$count(
			projectPersonLevels,
			eq(projectPersonLevels.userId, userId),
		),
		sessions: await db.$count(sessions, eq(sessions.userId, userId)),
		twoFactors: await db.$count(twoFactors, eq(twoFactors.userId, userId)),
		userRoles: await db.$count(userRoles, eq(userRoles.userId, userId)),
	};
}

/**
 * @param app - The app under test.
 * @param cookie - A session.
 * @param person - The person to anonymize and the reason.
 * @param person.id - The person.
 * @param person.reason - The reason.
 * @returns The answer.
 */
async function anonymize(
	app: TestApp,
	cookie: string,
	person: { readonly id: string; readonly reason?: string },
): Promise<request.Response> {
	const { id, reason = REASON } = person;
	return write(app, cookie, ['post', `${USERS}/${id}/anonymize`]).send({ reason });
}

describe('deleting the data of a person (POST /api/users/:id/anonymize)', () => {
	let app: TestApp | undefined;

	async function start(): Promise<{ app: TestApp; erika: SignedIn; paula: string }> {
		app = await createTestApp();
		const paula = await createPaula(app);
		return { app, erika: await signedIn(app, { name: 'Erika Beispiel' }), paula };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('anonymizes a deactivated person', async () => {
		const { app: current, erika, paula } = await start();
		const db = current.get<Db>(DB);
		const before = await rowsAbout(db, paula);

		expect(Object.values(before)).not.toContain(0);

		const res = await anonymize(current, erika.cookie, { id: paula });

		expect(res.status).toBe(204);

		const [user] = await db.select().from(users).where(eq(users.id, paula));

		expect(user).toMatchObject({
			email: `geloescht-${paula}@anonymized.invalid`,
			emailVerified: false,
			image: null,
			name: '[anonymized]',
			twoFactorEnabled: false,
		});
		expect(user.anonymizedAt).toBeInstanceOf(Date);

		const after = await rowsAbout(db, paula);

		expect(new Set(Object.values(after))).toStrictEqual(new Set([0]));
	});

	it('keeps the history', async () => {
		const { app: current, erika, paula } = await start();
		const db = current.get<Db>(DB);
		const subject = { id: paula, type: 'user' };
		await appendAudit(db, {
			action: 'user.invited',
			actorId: erika.id,
			data: { roles: ['board'] },
			subject,
		});
		await appendAudit(db, {
			action: 'user.access_reset',
			actorId: paula,
			data: {},
			subject: { id: erika.id, type: 'user' },
		});
		await anonymize(current, erika.cookie, { id: paula });
		const res = await request(current.getHttpServer())
			.get(API_PATHS.auditPeople)
			.set('Cookie', erika.cookie);

		expect(auditListResponseSchema.parse(res.body).entries).toMatchObject([
			{
				action: 'user.anonymized',
				actor: { id: erika.id, name: 'Erika Beispiel' },
				reason: REASON,
				subject: { id: paula, name: null },
			},
			{ action: 'user.access_reset', actor: { id: paula, name: null } },
			{
				action: 'user.invited',
				data: { roles: ['board'] },
				subject: { id: paula, name: null },
			},
		]);
	});

	it('refuses an active person', async () => {
		const { app: current, erika } = await start();
		const max = await createUser(current);

		expect(answerOf(await anonymize(current, erika.cookie, { id: max.id }))).toStrictEqual({
			body: { error: 'not_deactivated' },
			status: 409,
		});
	});

	it('an anonymized person is gone', async () => {
		const { app: current, erika, paula } = await start();
		await anonymize(current, erika.cookie, { id: paula });
		const res = await request(current.getHttpServer()).get(USERS).set('Cookie', erika.cookie);
		const { people } = personListResponseSchema.parse(res.body);

		expect(people.map((person: Readonly<{ id: string }>) => person.id)).toStrictEqual([erika.id]);

		for (const step of ['reactivate', 'reset', 'deactivate']) {
			// oxlint-disable-next-line no-await-in-loop -- one after another, as an admin does it
			const again = await write(current, erika.cookie, ['post', `${USERS}/${paula}/${step}`]);

			expect(answerOf(again)).toStrictEqual({ body: { error: 'not_found' }, status: 404 });
		}

		expect(answerOf(await anonymize(current, erika.cookie, { id: paula }))).toStrictEqual({
			body: { error: 'not_found' },
			status: 404,
		});
	});

	it('needs a reason', async () => {
		const { app: current, erika, paula } = await start();

		expect(
			answerOf(await anonymize(current, erika.cookie, { id: paula, reason: '' })),
		).toStrictEqual({ body: { error: 'invalid_request' }, status: 400 });
	});

	it('only admins', async () => {
		const { app: current, paula } = await start();
		const max = await signedIn(current, { roles: ['board'] });

		expect(answerOf(await anonymize(current, max.cookie, { id: paula }))).toStrictEqual({
			body: { error: 'forbidden' },
			status: 403,
		});
	});

	it('frees the address', async () => {
		const { app: current, erika, paula } = await start();
		await anonymize(current, erika.cookie, { id: paula });
		const res = await write(current, erika.cookie, ['post', USERS]).send({
			email: PAULA_EMAIL,
			name: 'Paula Probe',
			roles: ['board'],
		});

		expect(res.status).toBe(201);
	});
});
