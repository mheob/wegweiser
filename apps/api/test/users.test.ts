import { randomUUID } from 'node:crypto';

import {
	API_PATHS,
	type Person,
	type Role,
	invitationLinkResponseSchema,
	personListResponseSchema,
} from '@wegweiser/shared';
import { and, eq, isNull } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { INVITATION_VALIDITY_DAYS, createInvitationToken } from '#/auth/invitation-token';
import { DB, type Db } from '#/db/client';
import { createInvitationsRepository } from '#/db/invitations-repository';
import { invitations, twoFactors, users } from '#/db/schema';
import { findUserIdByEmail, loadPrincipalData } from '#/db/sign-in-methods';
import { createUsersRepository, isEmailTaken } from '#/db/users-repository';
import type { MailSender, OutgoingMail } from '#/mail/mail-sender';
import { UsersService } from '#/users/users.service';
import { captureLogs } from '#test/logs';
import { MemoryMailSender } from '#test/memory-mail-sender';
import { createTestApp, type TestApp } from '#test/test-app';
import {
	type CreateUserOptions,
	type WriteMethod,
	answerOf,
	authPost,
	clientAddress,
	cookieHeader,
	createUser,
	listSessionIds,
	signInAs,
	writeRequest,
} from '#test/users';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const USERS = API_PATHS.users;
const LINK = /^http:\/\/localhost:3000\/einladung#[\w-]{43}$/u;
const EVIL_ORIGIN = 'https://evil.example';
const ERIKA = { email: 'Erika@Example.org', name: 'Erika Beispiel', roles: ['board'] } as const;
const NO_METHODS = { passkeys: 0, password: false, sso: [], totp: false };

const FORBIDDEN = { error: 'forbidden' };
const UNAUTHENTICATED = { error: 'unauthenticated' };
const NOT_FOUND = { error: 'not_found' };
const LAST_ADMIN = { error: 'last_admin' };
const PERSON_DEACTIVATED = { error: 'person_deactivated' };
const PERSON_ACTIVE = { error: 'person_active' };
const INVALID = { error: 'invalid_request' };

/** A person as `GET /api/users` lists them, to read only. */
type ListedPerson = Readonly<Omit<Person, 'roles'>> & { readonly roles: readonly Role[] };

/** A write to the people api: the method and the full path. */
type Route = readonly [WriteMethod, string];

/** A signed-in person: their id and the `Cookie` header of their session. */
interface SignedIn {
	readonly id: string;
	readonly cookie: string;
}

/**
 * Creates a person and signs them in.
 *
 * @param app - The app under test.
 * @param options - The person; default: Max Muster, an Admin with a passkey.
 * @returns The person's id and session.
 */
async function signedIn(app: TestApp, options: CreateUserOptions = {}): Promise<SignedIn> {
	const user = await createUser(app, {
		methods: ['passkey'],
		name: 'Max Muster',
		roles: ['admin'],
		...options,
	});
	return { cookie: await signInAs(app, user.id), id: user.id };
}

/**
 * @param app - The app under test.
 * @param cookie - The session.
 * @returns The response of `GET /api/users`.
 */
async function list(app: TestApp, cookie: string): Promise<request.Response> {
	return request(app.getHttpServer()).get(USERS).set('Cookie', cookie);
}

/**
 * @param app - The app under test.
 * @param cookie - The session of an admin.
 * @returns The people, as `GET /api/users` lists them.
 */
async function people(app: TestApp, cookie: string): Promise<readonly ListedPerson[]> {
	const res = await list(app, cookie);

	expect(res.status).toBe(200);

	return personListResponseSchema.parse(res.body).people;
}

/**
 * @param app - The app under test.
 * @param cookie - The session of an admin.
 * @param userId - The person.
 * @returns The person, as `GET /api/users` lists them.
 */
async function personOf(
	app: TestApp,
	cookie: string,
	userId: string,
): Promise<ListedPerson | undefined> {
	const all = await people(app, cookie);
	return all.find((person) => person.id === userId);
}

/**
 * A write to the people api from the app's own origin.
 *
 * @param app - The app under test.
 * @param cookie - The session.
 * @param route - The method and the path.
 * @returns The supertest request, to add a body to.
 */
function write(app: TestApp, cookie: string, route: Route): request.Test {
	const [method, path] = route;
	return writeRequest(app, method, path).set('Cookie', cookie);
}

/**
 * @param userId - The person.
 * @param action - `roles`, `reset`, `deactivate` or `reactivate`.
 * @returns The path of the action.
 */
function pathOf(userId: string, action: string): string {
	return `${USERS}/${userId}/${action}`;
}

/**
 * Creates an open invitation link for a person, as an earlier invitation would have.
 *
 * @param app - The app under test.
 * @param userId - The person.
 * @returns The token of the link.
 */
async function openLink(app: TestApp, userId: string): Promise<string> {
	const { token, tokenHash } = createInvitationToken();
	await createInvitationsRepository(app.get<Db>(DB)).create({
		createdBy: null,
		expiresAt: new Date(Date.now() + INVITATION_VALIDITY_DAYS * DAY_MS),
		purpose: 'invite',
		tokenHash,
		userId,
	});
	return token;
}

/**
 * Accepts an invitation link the way the invitation page does.
 *
 * @param app - The app under test.
 * @param link - The link, or only its token.
 * @returns The response.
 */
async function accept(app: TestApp, link: string): Promise<request.Response> {
	return authPost(app, API_PATHS.acceptInvitation)
		.set('X-Forwarded-For', clientAddress())
		.send({ token: link.split('#').at(-1) });
}

/**
 * @param app - The app under test.
 * @param cookie - A session.
 * @returns The response of `GET /api/me`.
 */
async function me(app: TestApp, cookie: string): Promise<request.Response> {
	return request(app.getHttpServer()).get(API_PATHS.me).set('Cookie', cookie);
}

/**
 * @param app - The app under test.
 * @param userId - The person.
 * @returns The person's sign-in methods.
 */
async function methodsOf(app: TestApp, userId: string): Promise<unknown> {
	const data = await loadPrincipalData(app.get<Db>(DB), userId);
	return data?.methods;
}

/**
 * @param app - The app under test.
 * @param userId - The person.
 * @returns The purposes of the person's links that are neither used nor revoked.
 */
async function openPurposes(app: TestApp, userId: string): Promise<string[]> {
	const rows = await app
		.get<Db>(DB)
		.select({ purpose: invitations.purpose })
		.from(invitations)
		.where(
			and(
				eq(invitations.userId, userId),
				isNull(invitations.usedAt),
				isNull(invitations.revokedAt),
			),
		);
	return rows.map((row) => row.purpose);
}

/**
 * @param app - The app under test.
 * @param email - The person's address.
 * @returns Who created the person's links, and for what.
 */
async function linksOf(app: TestApp, email: string): Promise<unknown> {
	const db = app.get<Db>(DB);
	const id = await findUserIdByEmail(db, email);
	if (id === null) return null;
	return db
		.select({ createdBy: invitations.createdBy, purpose: invitations.purpose })
		.from(invitations)
		.where(eq(invitations.userId, id));
}

/**
 * @param app - The app under test.
 * @param userId - The person.
 * @returns What a reset must leave behind of the person's sign-in: their sessions, their
 *   authenticator apps and the flag that asks for a code.
 */
async function signInRowsOf(app: TestApp, userId: string): Promise<unknown> {
	const db = app.get<Db>(DB);
	const [user] = await db
		.select({ twoFactorEnabled: users.twoFactorEnabled })
		.from(users)
		.where(eq(users.id, userId));
	const apps = await db.select().from(twoFactors).where(eq(twoFactors.userId, userId));
	return {
		apps,
		sessions: await listSessionIds(app, userId),
		twoFactorEnabled: user.twoFactorEnabled,
	};
}

/**
 * @param app - The app under test.
 * @param userId - The person.
 * @returns What a refused change must leave as it was: the person as the session guard loads them
 *   (roles, methods, deactivated), their sign-in rows and sessions, and their open links.
 */
async function accessOf(app: TestApp, userId: string): Promise<unknown> {
	return {
		open: await openPurposes(app, userId),
		principal: await loadPrincipalData(app.get<Db>(DB), userId),
		signIn: await signInRowsOf(app, userId),
	};
}

/** A mail port that is on but cannot send. */
class FailingMailSender implements MailSender {
	public readonly enabled = true;

	public async send(_mail: OutgoingMail): Promise<void> {
		await Promise.resolve();
		throw new Error('Mail provider refused erika@example.org with secret-token-123');
	}
}

describe('people administration (/api/users)', () => {
	let app: TestApp | undefined;

	/**
	 * Starts the app and keeps it, so that the test can close it.
	 *
	 * @param mailSender - Replaces the disabled mail port.
	 * @returns The initialized app.
	 */
	async function start(mailSender?: MailSender): Promise<TestApp> {
		app = await createTestApp(mailSender === undefined ? {} : { mailSender });
		return app;
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('only admins reach the people api', async () => {
		const current = await start();
		const board = await signedIn(current, { roles: ['board'] });
		const res = await list(current, board.cookie);

		expect(answerOf(res)).toStrictEqual({ body: FORBIDDEN, status: 403 });
	});

	it('invites a person and returns the link', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const res = await write(current, admin.cookie, ['post', USERS]).send(ERIKA);
		const answer = invitationLinkResponseSchema.parse(res.body);
		const expected = Date.now() + INVITATION_VALIDITY_DAYS * DAY_MS;
		const all = await people(current, admin.cookie);

		expect({ mailSent: answer.mailSent, status: res.status }).toStrictEqual({
			mailSent: false,
			status: 201,
		});
		expect(answer.link).toMatch(LINK);
		expect(Math.abs(Date.parse(answer.expiresAt) - expected)).toBeLessThan(MINUTE_MS);
		expect(all.find((person) => person.email === 'erika@example.org')).toMatchObject({
			invitationExpiresAt: answer.expiresAt,
			name: 'Erika Beispiel',
			roles: ['board'],
			state: 'setup_open',
		});
	});

	it('invites with a language and lists it', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const res = await write(current, admin.cookie, ['post', USERS]).send({
			...ERIKA,
			locale: 'en',
		});
		const all = await people(current, admin.cookie);

		expect(res.status).toBe(201);
		expect(all.find((person) => person.email === 'erika@example.org')?.locale).toBe('en');
		expect(all.find((person) => person.id === admin.id)?.locale).toBe('de');
	});

	it('an invitation without a language gets German', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const res = await write(current, admin.cookie, ['post', USERS]).send(ERIKA);
		const all = await people(current, admin.cookie);

		expect(res.status).toBe(201);
		expect(all.find((person) => person.email === 'erika@example.org')?.locale).toBe('de');
	});

	it('refuses an invitation with an unknown language', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const res = await write(current, admin.cookie, ['post', USERS]).send({
			...ERIKA,
			locale: 'xx',
		});
		const all = await people(current, admin.cookie);

		expect(answerOf(res)).toStrictEqual({ body: INVALID, status: 400 });
		expect(all.some((person) => person.email === 'erika@example.org')).toBe(false);
	});

	it('records who invited, and the link starts the setup', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const res = await write(current, admin.cookie, ['post', USERS]).send(ERIKA);
		const { link } = invitationLinkResponseSchema.parse(res.body);
		const accepted = await accept(current, link);
		const setup = await me(current, cookieHeader(accepted));

		await expect(linksOf(current, 'erika@example.org')).resolves.toStrictEqual([
			{ createdBy: admin.id, purpose: 'invite' },
		]);
		expect(setup.body).toMatchObject({ email: 'erika@example.org', setupComplete: false });
	});

	it('mails the link when mail is on', async () => {
		const sender = new MemoryMailSender();
		const current = await start(sender);
		const admin = await signedIn(current);
		const res = await write(current, admin.cookie, ['post', USERS]).send(ERIKA);
		const answer = invitationLinkResponseSchema.parse(res.body);

		expect({ mailSent: answer.mailSent, status: res.status }).toStrictEqual({
			mailSent: true,
			status: 201,
		});
		expect(sender.sent).toHaveLength(1);
		expect(sender.sent[0]).toMatchObject({ kind: 'invitation', to: 'erika@example.org' });
		expect(sender.sent[0].text).toContain(answer.link);
		// Beirat is addressed with "du".
		expect(sender.sent[0].text).toContain('Hallo Erika Beispiel,');
	});

	it('mails an English invitation to a person invited in English', async () => {
		const sender = new MemoryMailSender();
		const current = await start(sender);
		const admin = await signedIn(current);
		const res = await write(current, admin.cookie, ['post', USERS]).send({
			...ERIKA,
			locale: 'en',
		});
		const answer = invitationLinkResponseSchema.parse(res.body);

		expect({ mailSent: answer.mailSent, status: res.status }).toStrictEqual({
			mailSent: true,
			status: 201,
		});
		expect(sender.sent).toHaveLength(1);
		expect(sender.sent[0]).toMatchObject({
			kind: 'invitation',
			subject: 'Invitation to WEGweiser',
			to: 'erika@example.org',
		});
		expect(sender.sent[0].text).toContain('Hello Erika Beispiel,');
		expect(sender.sent[0].text.split('\n')).toContain(answer.link);
	});

	it('answers with the link when the mail fails', async () => {
		const current = await start(new FailingMailSender());
		const admin = await signedIn(current);
		const logs = captureLogs();
		const res = await write(current, admin.cookie, ['post', USERS]).send(ERIKA);
		const answer = invitationLinkResponseSchema.parse(res.body);
		const [, token] = answer.link.split('#');
		const text = logs();

		expect({ mailSent: answer.mailSent, status: res.status }).toStrictEqual({
			mailSent: false,
			status: 201,
		});
		expect(text).toContain('Sending the access mail failed');
		expect(text).not.toContain('secret-token-123');
		expect(text).not.toContain(token);
	});

	it('refuses a second person with the same address', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const first = await write(current, admin.cookie, ['post', USERS]).send(ERIKA);
		const second = await write(current, admin.cookie, ['post', USERS]).send({
			...ERIKA,
			email: ' erika@example.org ',
			name: 'Erika Beispiel (zweite)',
		});

		expect(first.status).toBe(201);
		expect(answerOf(second)).toStrictEqual({ body: { error: 'email_taken' }, status: 409 });
	});

	it('knows a taken address also when the insert finds it', async () => {
		const current = await start();
		const repository = createUsersRepository(current.get<Db>(DB));
		const erika = {
			email: 'erika@example.org',
			locale: 'de',
			name: 'Erika Beispiel',
			roles: ['board'],
		} as const;
		await repository.insertUser(erika);
		const failure: unknown = await repository.insertUser(erika).catch((error: unknown) => error);

		expect(isEmailTaken(failure)).toBe(true);
		expect(isEmailTaken(new Error('users_email_unique'))).toBe(false);
	});

	it('changes roles', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const erika = await createUser(current, { name: 'Erika Beispiel', roles: ['board'] });
		const res = await write(current, admin.cookie, ['put', pathOf(erika.id, 'roles')]).send({
			roles: ['property_management'],
		});

		expect(answerOf(res)).toStrictEqual({ body: {}, status: 204 });
		await expect(personOf(current, admin.cookie, erika.id)).resolves.toMatchObject({
			roles: ['property_management'],
		});
	});

	it('keeps at least one admin', async () => {
		const current = await start();
		const admin = await signedIn(current, { roles: ['admin', 'board'] });
		const route: Route = ['put', pathOf(admin.id, 'roles')];
		const alone = await write(current, admin.cookie, route).send({ roles: ['board'] });

		expect(answerOf(alone)).toStrictEqual({ body: LAST_ADMIN, status: 409 });

		await createUser(current, { methods: ['passkey'], name: 'Paula Probe', roles: ['admin'] });
		const withSecond = await write(current, admin.cookie, route).send({ roles: ['board'] });
		const data = await loadPrincipalData(current.get<Db>(DB), admin.id);
		const after = await list(current, admin.cookie);

		expect(withSecond.status).toBe(204);
		expect(data).toMatchObject({ roles: ['board'] });
		// The change applies at once: without the admin role, the people api is closed.
		expect(answerOf(after)).toStrictEqual({ body: FORBIDDEN, status: 403 });
	});

	it.each<[string, CreateUserOptions]>([
		['deactivated', { deactivated: true, methods: ['passkey'] }],
		['still in setup', { methods: [] }],
	])('an admin who is %s does not count as another admin', async (_state, options) => {
		const current = await start();
		const admin = await signedIn(current, { roles: ['admin', 'board'] });
		await createUser(current, { name: 'Paula Probe', roles: ['admin'], ...options });
		const res = await write(current, admin.cookie, ['put', pathOf(admin.id, 'roles')]).send({
			roles: ['board'],
		});

		expect(answerOf(res)).toStrictEqual({ body: LAST_ADMIN, status: 409 });
	});

	it('takes the admin role from another admin', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const paula = await createUser(current, {
			methods: ['passkey'],
			name: 'Paula Probe',
			roles: ['admin'],
		});
		const res = await write(current, admin.cookie, ['put', pathOf(paula.id, 'roles')]).send({
			roles: ['owner'],
		});

		expect(res.status).toBe(204);
		await expect(personOf(current, admin.cookie, paula.id)).resolves.toMatchObject({
			roles: ['owner'],
		});
	});

	it('a reset removes all sign-in methods and sessions', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const erika = await createUser(current, {
			methods: ['passkey', 'password', 'totp', 'google'],
			name: 'Erika Beispiel',
		});
		const cookie = await signInAs(current, erika.id);
		const previous = await openLink(current, erika.id);
		const before = await me(current, cookie);
		const res = await write(current, admin.cookie, ['post', pathOf(erika.id, 'reset')]);
		const after = await me(current, cookie);
		const previousAccept = await accept(current, previous);

		expect({ after: answerOf(after), before: before.status, reset: res.status }).toStrictEqual({
			after: { body: UNAUTHENTICATED, status: 401 },
			before: 200,
			reset: 201,
		});
		await expect(methodsOf(current, erika.id)).resolves.toStrictEqual(NO_METHODS);
		await expect(signInRowsOf(current, erika.id)).resolves.toStrictEqual({
			apps: [],
			sessions: [],
			twoFactorEnabled: false,
		});
		// The previous link is revoked; only the reset link is open.
		await expect(openPurposes(current, erika.id)).resolves.toStrictEqual(['reset']);
		expect(previousAccept.status).toBe(400);
	});

	it('the reset link starts a new setup', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const erika = await createUser(current, { methods: ['passkey'], name: 'Erika Beispiel' });
		const res = await write(current, admin.cookie, ['post', pathOf(erika.id, 'reset')]);
		const answer = invitationLinkResponseSchema.parse(res.body);
		const listed = await personOf(current, admin.cookie, erika.id);
		const accepted = await accept(current, answer.link);
		const setup = await me(current, cookieHeader(accepted));

		expect(answer.mailSent).toBe(false);
		expect(answer.link).toMatch(LINK);
		expect(listed).toMatchObject({ invitationExpiresAt: answer.expiresAt, state: 'setup_open' });
		expect(setup.body).toMatchObject({ id: erika.id, setupComplete: false });
	});

	it('mails the reset link when mail is on', async () => {
		const sender = new MemoryMailSender();
		const current = await start(sender);
		const admin = await signedIn(current);
		const max = await createUser(current, {
			email: 'max.muster@example.org',
			methods: ['passkey'],
			roles: ['property_management'],
		});
		const res = await write(current, admin.cookie, ['post', pathOf(max.id, 'reset')]);
		const answer = invitationLinkResponseSchema.parse(res.body);

		expect(answer.mailSent).toBe(true);
		expect(sender.sent).toHaveLength(1);
		expect(sender.sent[0]).toMatchObject({ kind: 'reset', to: 'max.muster@example.org' });
		expect(sender.sent[0].text).toContain(answer.link);
		// The property management is addressed with "Sie".
		expect(sender.sent[0].text).toContain('Guten Tag');
	});

	it('never resets the access of the last active admin', async () => {
		const current = await start();
		const admin = await signedIn(current, {
			methods: ['passkey', 'password', 'totp'],
			roles: ['admin', 'board'],
		});
		const route: Route = ['post', pathOf(admin.id, 'reset')];
		const before = await accessOf(current, admin.id);
		const alone = await write(current, admin.cookie, route);
		const stillSignedIn = await me(current, admin.cookie);

		expect(answerOf(alone)).toStrictEqual({ body: LAST_ADMIN, status: 409 });
		// Rolled back: the admin keeps their methods, their session and gets no link.
		await expect(accessOf(current, admin.id)).resolves.toStrictEqual(before);
		expect({ before, me: stillSignedIn.status }).toMatchObject({
			before: { open: [], principal: { methods: { passkeys: 1, password: true, totp: true } } },
			me: 200,
		});

		await createUser(current, { methods: ['passkey'], name: 'Paula Probe', roles: ['admin'] });
		const withSecond = await write(current, admin.cookie, route);

		expect(withSecond.status).toBe(201);
	});

	it('refuses to reset a deactivated person', async () => {
		const sender = new MemoryMailSender();
		const current = await start(sender);
		const admin = await signedIn(current);
		const erika = await createUser(current, {
			deactivated: true,
			methods: ['passkey', 'password', 'totp'],
			name: 'Erika Beispiel',
		});
		const before = await accessOf(current, erika.id);
		const res = await write(current, admin.cookie, ['post', pathOf(erika.id, 'reset')]);

		expect(answerOf(res)).toStrictEqual({ body: PERSON_DEACTIVATED, status: 409 });
		// No link that the person could never use, and no mail with it.
		await expect(accessOf(current, erika.id)).resolves.toStrictEqual(before);
		expect({ before, sent: sender.sent }).toMatchObject({
			before: {
				principal: { deactivated: true, methods: { passkeys: 1, password: true, totp: true } },
			},
			sent: [],
		});
	});

	it('deactivation ends sessions and voids links', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const erika = await createUser(current, { methods: ['passkey'], name: 'Erika Beispiel' });
		const cookie = await signInAs(current, erika.id);
		const link = await openLink(current, erika.id);
		const res = await write(current, admin.cookie, ['post', pathOf(erika.id, 'deactivate')]);
		const after = await me(current, cookie);
		const accepted = await accept(current, link);

		expect(answerOf(res)).toStrictEqual({ body: {}, status: 204 });
		expect(answerOf(after)).toStrictEqual({ body: UNAUTHENTICATED, status: 401 });
		expect(accepted.status).toBe(400);
		await expect(signInRowsOf(current, erika.id)).resolves.toMatchObject({ sessions: [] });
		await expect(personOf(current, admin.cookie, erika.id)).resolves.toMatchObject({
			invitationExpiresAt: null,
			state: 'deactivated',
		});
	});

	it('an admin cannot deactivate themselves', async () => {
		const current = await start();
		const admin = await signedIn(current);
		await createUser(current, { methods: ['passkey'], name: 'Paula Probe', roles: ['admin'] });
		const res = await write(current, admin.cookie, ['post', pathOf(admin.id, 'deactivate')]);

		expect(answerOf(res)).toStrictEqual({ body: { error: 'self_deactivation' }, status: 409 });
		await expect(listSessionIds(current, admin.id)).resolves.toHaveLength(1);
	});

	it('never deactivates the last active admin', async () => {
		const current = await start();
		const admin = await createUser(current, { methods: ['passkey'], roles: ['admin'] });
		const board = await createUser(current, { methods: ['passkey'], roles: ['board'] });
		// Through the service: the people api lets only admins act, and the acting admin counts.
		const service = current.get(UsersService);

		await expect(service.deactivate(board.id, admin.id)).rejects.toMatchObject({
			code: 'last_admin',
		});
		await expect(loadPrincipalData(current.get<Db>(DB), admin.id)).resolves.toMatchObject({
			deactivated: false,
		});
	});

	it('deactivates another admin', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const paula = await createUser(current, {
			methods: ['passkey'],
			name: 'Paula Probe',
			roles: ['admin'],
		});
		const res = await write(current, admin.cookie, ['post', pathOf(paula.id, 'deactivate')]);

		expect(res.status).toBe(204);
		await expect(personOf(current, admin.cookie, paula.id)).resolves.toMatchObject({
			state: 'deactivated',
		});
	});

	it('reactivation gives a new link', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const erika = await createUser(current, {
			deactivated: true,
			methods: ['passkey', 'password', 'totp'],
			name: 'Erika Beispiel',
		});
		const res = await write(current, admin.cookie, ['post', pathOf(erika.id, 'reactivate')]);
		const answer = invitationLinkResponseSchema.parse(res.body);
		const listed = await personOf(current, admin.cookie, erika.id);
		// Never an invitation to a person who still has sign-in methods.
		const state = {
			methods: await methodsOf(current, erika.id),
			open: await openPurposes(current, erika.id),
		};
		const accepted = await accept(current, answer.link);

		expect({ mailSent: answer.mailSent, status: res.status }).toStrictEqual({
			mailSent: false,
			status: 201,
		});
		expect(listed).toMatchObject({ invitationExpiresAt: answer.expiresAt, state: 'setup_open' });
		expect(state).toStrictEqual({ methods: NO_METHODS, open: ['invite'] });
		expect(accepted.status).toBe(200);
	});

	it.each<[string, CreateUserOptions]>([
		['active', { methods: ['passkey', 'password', 'totp'] }],
		['still in setup', { methods: [] }],
	])('refuses to reactivate a person who is %s', async (_state, options) => {
		const sender = new MemoryMailSender();
		const current = await start(sender);
		const admin = await signedIn(current);
		const erika = await createUser(current, { name: 'Erika Beispiel', ...options });
		const cookie = await signInAs(current, erika.id);
		await openLink(current, erika.id);
		const before = await accessOf(current, erika.id);
		const res = await write(current, admin.cookie, ['post', pathOf(erika.id, 'reactivate')]);
		const stillSignedIn = await me(current, cookie);

		expect(answerOf(res)).toStrictEqual({ body: PERSON_ACTIVE, status: 409 });
		// The person keeps their methods, their session and their open link; no mail goes out.
		await expect(accessOf(current, erika.id)).resolves.toStrictEqual(before);
		expect({ before, me: stillSignedIn.status, sent: sender.sent }).toMatchObject({
			before: { open: ['invite'], signIn: { sessions: [expect.any(String)] } },
			me: 200,
			sent: [],
		});
	});

	it('an unknown person', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const id = randomUUID();
		const reset = await write(current, admin.cookie, ['post', pathOf(id, 'reset')]);
		const roles = await write(current, admin.cookie, ['put', pathOf(id, 'roles')]).send({
			roles: ['board'],
		});
		const deactivate = await write(current, admin.cookie, ['post', pathOf(id, 'deactivate')]);
		const reactivate = await write(current, admin.cookie, ['post', pathOf(id, 'reactivate')]);
		const notFound = { body: NOT_FOUND, status: 404 };

		expect({
			deactivate: answerOf(deactivate),
			reactivate: answerOf(reactivate),
			reset: answerOf(reset),
			roles: answerOf(roles),
		}).toStrictEqual({
			deactivate: notFound,
			reactivate: notFound,
			reset: notFound,
			roles: notFound,
		});
	});

	it('an invalid invitation', async () => {
		const current = await start();
		const admin = await signedIn(current);
		const noRoles = await write(current, admin.cookie, ['post', USERS]).send({
			...ERIKA,
			roles: [],
		});
		const badAddress = await write(current, admin.cookie, ['post', USERS]).send({
			...ERIKA,
			email: 'erika',
		});
		const badId = await write(current, admin.cookie, ['post', pathOf('not-a-uuid', 'reset')]);
		const badRole = await write(current, admin.cookie, ['put', pathOf(admin.id, 'roles')]).send({
			roles: ['king'],
		});
		const invalid = { body: INVALID, status: 400 };

		expect({
			badAddress: answerOf(badAddress),
			badId: answerOf(badId),
			badRole: answerOf(badRole),
			noRoles: answerOf(noRoles),
		}).toStrictEqual({ badAddress: invalid, badId: invalid, badRole: invalid, noRoles: invalid });
	});

	it('lists people by name in German order', async () => {
		const current = await start();
		const admin = await signedIn(current);
		// Lowercase first: German order ignores case, the order of code points would put it last.
		await createUser(current, { methods: ['passkey'], name: 'erika Beispiel' });
		await createUser(current, { name: 'Paula Probe', roles: ['owner'] });
		const all = await people(current, admin.cookie);

		expect(all.map((person) => [person.name, person.state])).toStrictEqual([
			['erika Beispiel', 'active'],
			['Max Muster', 'active'],
			['Paula Probe', 'setup_open'],
		]);
		expect(all.find((person) => person.name === 'Paula Probe')).toMatchObject({
			invitationExpiresAt: null,
			roles: ['owner'],
		});
	});
});

/** A write route of the people api, for the checks that every write route needs. */
interface WriteRoute {
	readonly name: string;
	readonly method: WriteMethod;
	readonly path: (userId: string) => string;
	readonly body: Readonly<Record<string, string | readonly string[]>>;
}

const WRITE_ROUTES: readonly WriteRoute[] = [
	{ body: ERIKA, method: 'post', name: 'inviting', path: () => USERS },
	{
		body: { roles: ['owner'] },
		method: 'put',
		name: 'changing roles',
		path: (id) => pathOf(id, 'roles'),
	},
	{ body: {}, method: 'post', name: 'a reset', path: (id) => pathOf(id, 'reset') },
	{ body: {}, method: 'post', name: 'deactivating', path: (id) => pathOf(id, 'deactivate') },
	{ body: {}, method: 'post', name: 'reactivating', path: (id) => pathOf(id, 'reactivate') },
];

describe('the people api refuses', () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it.each(WRITE_ROUTES)(
		'$name without a session, with the wrong role or from another origin',
		async ({ body, method, path }) => {
			app = await createTestApp();
			const admin = await signedIn(app);
			const board = await signedIn(app, { roles: ['board'] });
			const target = await createUser(app, { methods: ['passkey'], name: 'Erika Beispiel' });
			await signInAs(app, target.id);
			const url = path(target.id);
			const anonymous = await writeRequest(app, method, url).send(body);
			const wrongRole = await write(app, board.cookie, [method, url]).send(body);
			const wrongOrigin = await writeRequest(app, method, url)
				.set('Origin', EVIL_ORIGIN)
				.set('Cookie', admin.cookie)
				.send(body);
			const db = app.get<Db>(DB);
			const sessions = await listSessionIds(app, target.id);
			const unchanged = {
				invited: await findUserIdByEmail(db, 'erika@example.org'),
				open: await openPurposes(app, target.id),
				person: await loadPrincipalData(db, target.id),
				sessions: sessions.length,
			};

			expect({
				anonymous: answerOf(anonymous),
				wrongOrigin: answerOf(wrongOrigin),
				wrongRole: answerOf(wrongRole),
			}).toStrictEqual({
				anonymous: { body: UNAUTHENTICATED, status: 401 },
				wrongOrigin: { body: FORBIDDEN, status: 403 },
				wrongRole: { body: FORBIDDEN, status: 403 },
			});
			expect(unchanged).toMatchObject({
				invited: null,
				open: [],
				person: { deactivated: false, methods: { passkeys: 1 }, roles: ['board'] },
				sessions: 1,
			});
		},
	);
});
