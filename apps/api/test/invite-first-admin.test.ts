import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { AppModule } from '#/app.module';
import { runInviteFirstAdmin } from '#/cli/invite-first-admin';
import { APP_CONFIG } from '#/config';
import { DB, type Db } from '#/db/client';
import { invitations } from '#/db/schema';
import { findUserIdByEmail, loadPrincipalData } from '#/db/sign-in-methods';
import type { MailSender } from '#/mail/mail-sender';
import { UsersService } from '#/users/users.service';
import { becomeAppRole } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import { MemoryMailSender } from '#test/memory-mail-sender';
import { TEST_CONFIG, createTestApp, type TestApp } from '#test/test-app';
import { createTestDb } from '#test/test-db';
import { createUser } from '#test/users';

const ERIKA = ['--name', 'Erika Beispiel', '--email', 'erika@example.org'] as const;
const LINK_LINE = /^Invitation link: http:\/\/localhost:3000\/einladung#[\w-]{43}$/u;
const DATE_LINE = /^Valid until: \d{2}\.\d{2}\.\d{4}$/u;
const USAGE = 'Usage: pnpm run admin:invite-first -- --name "<full name>" --email <address>';
const ADMIN_EXISTS = { code: 1, lines: ['An admin already exists'] };

/** What the command returned and printed. */
interface Result {
	readonly code: number;
	readonly lines: readonly string[];
}

/**
 * Runs the command and collects what it prints.
 *
 * @param app - The app context.
 * @param argv - The command's arguments.
 * @returns The exit code and the printed lines.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Nest's application context, a class
async function run(app: INestApplicationContext, argv: readonly string[]): Promise<Result> {
	const lines: string[] = [];
	const code = await runInviteFirstAdmin(app, argv, (line) => {
		lines.push(line);
	});
	return { code, lines };
}

/**
 * @param db - The database.
 * @param email - The address.
 * @returns The person with the address, their roles and who created their links, or `null`.
 */
async function storedPerson(db: Db, email: string): Promise<unknown> {
	const id = await findUserIdByEmail(db, email);
	if (id === null) return null;
	const data = await loadPrincipalData(db, id);
	const links = await db
		.select({ createdBy: invitations.createdBy, purpose: invitations.purpose })
		.from(invitations)
		.where(eq(invitations.userId, id));
	return { email: data?.email, links, name: data?.name, roles: data?.roles };
}

describe('the first-admin command', () => {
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

	it('creates the first admin', async () => {
		const current = await start();
		const { code, lines } = await run(current, ERIKA);

		expect(code).toBe(0);
		expect(lines).toHaveLength(2);
		expect(lines[0]).toMatch(LINK_LINE);
		expect(lines[1]).toMatch(DATE_LINE);
		// Nobody invited the first admin.
		await expect(storedPerson(current.get<Db>(DB), 'erika@example.org')).resolves.toStrictEqual({
			email: 'erika@example.org',
			links: [{ createdBy: null, purpose: 'invite' }],
			name: 'Erika Beispiel',
			roles: ['board', 'admin'],
		});
	});

	it('prints the expiry as a date in Berlin time', async () => {
		const current = await start();
		vi.spyOn(current.get(UsersService), 'inviteFirstAdmin').mockResolvedValue({
			expiresAt: '2027-01-08T23:30:00.000Z',
			link: 'http://localhost:3000/einladung#beispiel',
			mailSent: false,
		});

		await expect(run(current, ERIKA)).resolves.toStrictEqual({
			code: 0,
			lines: [
				'Invitation link: http://localhost:3000/einladung#beispiel',
				'Valid until: 09.01.2027',
			],
		});
	});

	it('refuses when an admin exists', async () => {
		const current = await start();
		await createUser(current, { methods: ['passkey'], roles: ['admin'] });

		await expect(run(current, ERIKA)).resolves.toStrictEqual(ADMIN_EXISTS);
		await expect(storedPerson(current.get<Db>(DB), 'erika@example.org')).resolves.toBeNull();
	});

	it('refuses when a deactivated admin exists', async () => {
		const current = await start();
		await createUser(current, { deactivated: true, methods: ['passkey'], roles: ['admin'] });

		await expect(run(current, ERIKA)).resolves.toStrictEqual(ADMIN_EXISTS);
	});

	it('explains missing arguments', async () => {
		const current = await start();
		const usage = { code: 1, lines: [USAGE] };
		const results = {
			nameOnly: await run(current, ['--name', 'Erika Beispiel']),
			none: await run(current, []),
			unknown: await run(current, [...ERIKA, '--role', 'board']),
		};

		expect(results).toStrictEqual({ nameOnly: usage, none: usage, unknown: usage });
		expect(USAGE).toMatch(/--name .*--email /u);
		await expect(storedPerson(current.get<Db>(DB), 'erika@example.org')).resolves.toBeNull();
	});

	it('refuses an invalid address', async () => {
		const current = await start();
		const result = await run(current, ['--name', 'Erika Beispiel', '--email', 'erika']);

		expect(result).toStrictEqual({ code: 1, lines: ['Invalid name or e-mail address'] });
		await expect(findUserIdByEmail(current.get<Db>(DB), 'erika')).resolves.toBeNull();
	});

	it('takes the arguments after the separator of pnpm run', async () => {
		const current = await start();
		// `pnpm run admin:invite-first -- --name … --email …` passes the `--` on.
		const result = await run(current, [
			'--',
			'--name',
			' Erika Beispiel ',
			'--email',
			'Erika@Example.org',
		]);

		expect(result.code).toBe(0);
		await expect(storedPerson(current.get<Db>(DB), 'erika@example.org')).resolves.toMatchObject({
			email: 'erika@example.org',
			name: 'Erika Beispiel',
		});
	});

	it('never prints the message of an unexpected error', async () => {
		const current = await start();
		vi.spyOn(current.get(UsersService), 'inviteFirstAdmin').mockRejectedValue(
			new Error('insert into "invitations" values ($1) params: geheimer-hash'),
		);
		const logs = captureLogs();
		const result = await run(current, ERIKA);
		const text = logs();

		expect(result).toStrictEqual({ code: 1, lines: ['Inviting the first admin failed'] });
		expect(text).toContain('Inviting the first admin failed');
		expect(text).not.toContain('geheimer-hash');
	});

	it('mails the link when mail is on', async () => {
		const sender = new MemoryMailSender();
		const current = await start(sender);
		const { code, lines } = await run(current, ERIKA);

		expect(code).toBe(0);
		expect(sender.sent).toHaveLength(1);
		expect(sender.sent[0]).toMatchObject({ kind: 'invitation', to: 'erika@example.org' });
		expect(sender.sent[0].text).toContain(lines[0].replace('Invitation link: ', ''));
	});
});

describe('the first-admin command without an HTTP server', () => {
	let context: INestApplicationContext | undefined;

	afterEach(async () => {
		await context?.close();
		context = undefined;
		vi.unstubAllEnvs();
	});

	it('starts on the application context of `NestFactory`, as the command does', async () => {
		// The configuration as the operator sets it; nothing connects to the database here.
		vi.stubEnv('APP_DATABASE_URL', 'postgres://beispiel@localhost:1/unused');
		vi.stubEnv('APP_ORIGIN', TEST_CONFIG.appOrigin);
		vi.stubEnv('AUTH_SECRET', TEST_CONFIG.authSecret);
		vi.stubEnv('WEG_ADDRESS', TEST_CONFIG.identity.address);
		vi.stubEnv('WEG_CONTACT_EMAIL', TEST_CONFIG.identity.contactEmail);
		// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- Nest's options class has only fields
		context = await NestFactory.createApplicationContext(AppModule, { logger: false });

		await expect(run(context, [])).resolves.toStrictEqual({ code: 1, lines: [USAGE] });
	});

	it('runs on a plain application context, as `node dist/cli/invite-first-admin.js` does', async () => {
		// What `NestFactory.createApplicationContext(AppModule)` builds: the modules without an HTTP
		// adapter, here on a test database and the test configuration.
		const db = await createTestDb();
		await becomeAppRole(db);
		const testing: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
			.overrideProvider(DB)
			.useValue(db)
			.overrideProvider(APP_CONFIG)
			.useValue(TEST_CONFIG)
			.compile();
		context = testing;
		await testing.init();
		const { code, lines } = await run(context, ERIKA);

		expect(code).toBe(0);
		expect(lines[0]).toMatch(LINK_LINE);
	});
});
