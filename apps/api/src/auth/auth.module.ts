import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AccountController } from '#/auth/account.controller';
import { AUTH, AUTH_TEST_UTILS, createAuth } from '#/auth/auth';
import { AuthOptionsController } from '#/auth/auth-options.controller';
import { MeController } from '#/auth/me.controller';
import { OriginGuard } from '#/auth/origin.guard';
import { SessionGuard } from '#/auth/session.guard';
import { APP_CONFIG, type AppConfig } from '#/config';
import { DB, type Db } from '#/db/client';

// Global, so that `configureApp` and later feature modules can inject `AUTH`.
@Global()
@Module({
	controllers: [MeController, AuthOptionsController, AccountController],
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
		// Global guards run in this order: the origin check first, so it covers `@Public()` routes and
		// refuses a cross-site write before anything reads the session.
		{ provide: APP_GUARD, useClass: OriginGuard },
		{ provide: APP_GUARD, useClass: SessionGuard },
	],
})
export class AuthModule {}
