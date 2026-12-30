import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AbstractLoader, ExpressLoader } from '@nestjs/serve-static';
import { Test } from '@nestjs/testing';

import { AppModule } from '#/app.module';
import { AUTH_TEST_UTILS } from '#/auth/auth';
import { CLOCK, type Clock, systemClock } from '#/common/clock';
import { APP_CONFIG, type AppConfig } from '#/config';
import { configureApp } from '#/configure-app';
import { DB, type Db } from '#/db/client';
import { RUNTIME_ROLE_CHECK_TIMEOUT_MS } from '#/db/runtime-role';
import { DisabledMailSender } from '#/mail/disabled-mail-sender';
import { MAIL_SENDER, MAIL_SEND_BUDGET_MS, type MailSender } from '#/mail/mail-sender';
import { becomeAppRole } from '#test/db-roles';
import { closeTestDb, createTestDb } from '#test/test-db';

const ROLE_CHECK_TIMEOUT_MS = 100;
// Short, so that a test with a hanging mail service stays quick.
const SEND_BUDGET_MS = 200;

interface TestAppOptions {
	/** Left as it is: the caller chooses its role. */
	readonly db?: Db;
	/** The role of the default database: the app's own, as in production, or the owner. */
	readonly dbRole?: 'app' | 'owner';
	/** Replaces the time of the machine. */
	readonly clock?: Clock;
	readonly controllers?: readonly Type[];
	readonly config?: Partial<AppConfig>;
	/** Default: mail is off. `configured` keeps what the app builds from its configuration. */
	readonly mailSender?: MailSender | 'configured';
}

/**
 * @param role - The role to act as.
 * @returns A migrated database of its own.
 */
async function createAppDb(role: 'app' | 'owner'): Promise<Db> {
	const db = await createTestDb();
	if (role === 'app') await becomeAppRole(db);
	return db;
}

/**
 * Lets `app.close()` end the database that was made for the app. Each PGlite holds a Postgres of its
 * own, hundreds of megabytes, and the module closes only a real pool: unclosed ones pile up until a
 * CI runner runs out of memory.
 *
 * @param app - The app.
 * @param db - Its own database.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an app and a database
function closeWithApp(app: TestApp, db: Db): void {
	const close = app.close.bind(app);
	app.close = async (): Promise<void> => {
		await close();
		await closeTestDb(db);
	};
}

/** The configuration of the app under test; `createTestApp` takes overrides. */
export const TEST_CONFIG: AppConfig = {
	appOrigin: 'http://localhost:3000',
	appVersion: 'test',
	// An invented test value of 40 characters, never used outside the tests.
	authSecret: 'q7Rk2vNwX9pLm4TzH8sYc3BdF6gJ0aEu5WiVnKoC',
	blobStore: null,
	cronSecret: null,
	databaseUrl: 'postgres://unused',
	fileStorageDir: undefined,
	identity: {
		address: 'Musterstraße 1, 12345 Musterstadt',
		contactEmail: 'beirat@example.org',
	},
	mail: null,
	port: 0,
	scheduler: 'off',
	sso: {},
	webDistDir: undefined,
};

/** The app under test, on Express like in `main.ts`; supertest calls its Node HTTP server. */
export type TestApp = NestExpressApplication;

/**
 * Boots the real `AppModule` the way `main.ts` does, with Better Auth's `testUtils` (`signInAs`).
 *
 * @param options - `db` replaces the fresh PGlite database, `dbRole` picks the role of the fresh one,
 *   `controllers` adds test-only routes, `config` overrides parts of the test configuration, and
 *   `clock` and `mailSender` replace the time and the mail port.
 * @returns The initialized app; close it after the test.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- holds a database and classes
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
	const { mailSender = new DisabledMailSender() } = options;
	const own = options.db === undefined ? await createAppDb(options.dbRole ?? 'app') : undefined;
	const builder = Test.createTestingModule({
		controllers: [...(options.controllers ?? [])],
		imports: [AppModule],
	})
		.overrideProvider(DB)
		.useValue(options.db ?? own)
		.overrideProvider(APP_CONFIG)
		.useValue({ ...TEST_CONFIG, ...options.config })
		.overrideProvider(CLOCK)
		.useValue(options.clock ?? systemClock)
		// Short, so that a database that never answers does not hold up the test.
		.overrideProvider(RUNTIME_ROLE_CHECK_TIMEOUT_MS)
		.useValue(ROLE_CHECK_TIMEOUT_MS)
		.overrideProvider(MAIL_SEND_BUDGET_MS)
		.useValue(SEND_BUDGET_MS)
		.overrideProvider(AUTH_TEST_UTILS)
		.useValue(true)
		// `compile()` creates the providers before the app has its HTTP adapter, so `ServeStaticModule`
		// would pick its no-op loader. `NestFactory.create` (main.ts) sets the adapter first and gets
		// the Express loader; the tests use the same.
		.overrideProvider(AbstractLoader)
		.useClass(ExpressLoader);
	if (mailSender !== 'configured') builder.overrideProvider(MAIL_SENDER).useValue(mailSender);
	const moduleRef = await builder.compile();
	// Like `main.ts`: `configureApp` adds the body parsers after the auth handler.
	// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- Nest's options class has only fields
	const app = moduleRef.createNestApplication<TestApp>({ bodyParser: false });
	configureApp(app);
	await app.init();
	if (own !== undefined) closeWithApp(app, own);
	return app;
}
