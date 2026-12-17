import { Global, Module } from '@nestjs/common';

import { AUTH, AUTH_TEST_UTILS, createAuth } from '#/auth/auth';
import { APP_CONFIG, type AppConfig } from '#/config';
import { DB, type Db } from '#/db/client';

// Global, so that `configureApp` and later feature modules can inject `AUTH`.
@Global()
@Module({
	exports: [AUTH],
	providers: [
		// The tests override it with `true` (`createTestApp`).
		{ provide: AUTH_TEST_UTILS, useValue: false },
		{
			inject: [DB, APP_CONFIG, AUTH_TEST_UTILS],
			provide: AUTH,
			useFactory: (db: Db, config: AppConfig, testUtils: boolean) =>
				createAuth({ config, db, testUtils }),
		},
	],
})
export class AuthModule {}
