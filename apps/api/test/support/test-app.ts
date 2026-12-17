import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AbstractLoader, ExpressLoader } from '@nestjs/serve-static';
import { Test } from '@nestjs/testing';

import { AppModule } from '#/app.module';
import { AUTH_TEST_UTILS } from '#/auth/auth';
import { APP_CONFIG, type AppConfig } from '#/config';
import { configureApp } from '#/configure-app';
import { DB, type Db } from '#/db/client';
import { DisabledMailSender } from '#/mail/disabled-mail-sender';
import { MAIL_SENDER, type MailSender } from '#/mail/mail-sender';
import { createTestDb } from '#test/test-db';

interface TestAppOptions {
	readonly db?: Db;
	readonly controllers?: readonly Type[];
	readonly config?: Partial<AppConfig>;
	/** Replaces the app's `DisabledMailSender`, for example with a `MemoryMailSender`. */
	readonly mailSender?: MailSender;
}

/** The configuration of the app under test; `createTestApp` takes overrides. */
export const TEST_CONFIG: AppConfig = {
	appOrigin: 'http://localhost:3000',
	appVersion: 'test',
	// An invented test value of 40 characters, never used outside the tests.
	authSecret: 'q7Rk2vNwX9pLm4TzH8sYc3BdF6gJ0aEu5WiVnKoC',
	databaseUrl: 'postgres://unused',
	identity: {
		address: 'Musterstraße 1, 12345 Musterstadt',
		contactEmail: 'beirat@example.org',
		logoAlt: 'Logo der WEG Musterstraße 1',
	},
	port: 0,
	sso: {},
	webDistDir: undefined,
};

/** The app under test, on Express like in `main.ts`; supertest calls its Node HTTP server. */
export type TestApp = NestExpressApplication;

/**
 * Boots the real `AppModule` the way `main.ts` does, with Better Auth's `testUtils` (`signInAs`).
 *
 * @param options - `db` replaces the fresh PGlite database, `controllers` adds test-only routes,
 *   `config` overrides parts of the test configuration, and `mailSender` replaces the mail port.
 * @returns The initialized app; close it after the test.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- holds a database and classes
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
	const moduleRef = await Test.createTestingModule({
		controllers: [...(options.controllers ?? [])],
		imports: [AppModule],
	})
		.overrideProvider(DB)
		.useValue(options.db ?? (await createTestDb()))
		.overrideProvider(APP_CONFIG)
		.useValue({ ...TEST_CONFIG, ...options.config })
		.overrideProvider(AUTH_TEST_UTILS)
		.useValue(true)
		.overrideProvider(MAIL_SENDER)
		.useValue(options.mailSender ?? new DisabledMailSender())
		// `compile()` creates the providers before the app has its HTTP adapter, so `ServeStaticModule`
		// would pick its no-op loader. `NestFactory.create` (main.ts) sets the adapter first and gets
		// the Express loader; the tests use the same.
		.overrideProvider(AbstractLoader)
		.useClass(ExpressLoader)
		.compile();
	// Like `main.ts`: `configureApp` adds the body parsers after the auth handler.
	// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- Nest's options class has only fields
	const app = moduleRef.createNestApplication<TestApp>({ bodyParser: false });
	configureApp(app);
	await app.init();
	return app;
}
