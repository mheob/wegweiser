import type { Server } from 'node:http';

import type { INestApplication, Type } from '@nestjs/common';
import { AbstractLoader, ExpressLoader } from '@nestjs/serve-static';
import { Test } from '@nestjs/testing';

import { AppModule } from '../../src/app.module.js';
import { APP_CONFIG, type AppConfig } from '../../src/config.js';
import { configureApp } from '../../src/configure-app.js';
import { DB, type Db } from '../../src/db/client.js';
import { createTestDb } from './test-db.js';

interface TestAppOptions {
	readonly db?: Db;
	readonly controllers?: readonly Type[];
	readonly config?: Partial<AppConfig>;
}

const TEST_CONFIG: AppConfig = {
	appVersion: 'test',
	databaseUrl: 'postgres://unused',
	port: 0,
	webDistDir: undefined,
};

/** The app under test, with the Node HTTP server that supertest calls. */
export type TestApp = INestApplication<Server>;

/**
 * Boots the real `AppModule` the way `main.ts` does.
 *
 * @param options - `db` replaces the fresh PGlite database, `controllers` adds test-only routes, and
 *   `config` overrides parts of the test configuration.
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
		// `compile()` creates the providers before the app has its HTTP adapter, so `ServeStaticModule`
		// would pick its no-op loader. `NestFactory.create` (main.ts) sets the adapter first and gets
		// the Express loader; the tests use the same.
		.overrideProvider(AbstractLoader)
		.useClass(ExpressLoader)
		.compile();
	const app = moduleRef.createNestApplication<TestApp>();
	configureApp(app);
	await app.init();
	return app;
}
