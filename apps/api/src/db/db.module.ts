import { Global, Inject, Module, type OnModuleDestroy } from '@nestjs/common';

import { APP_CONFIG, type AppConfig } from '#/config';
import { DB, type Db, closeDb, createDb } from '#/db/client';
import { RUNTIME_ROLE_CHECK_TIMEOUT_MS, RuntimeRoleCheck } from '#/db/runtime-role';

const ROLE_CHECK_TIMEOUT_MS = 3000;

@Global()
@Module({
	exports: [DB],
	providers: [
		{
			inject: [APP_CONFIG],
			provide: DB,
			useFactory: (config: AppConfig) => createDb(config.databaseUrl),
		},
		{ provide: RUNTIME_ROLE_CHECK_TIMEOUT_MS, useValue: ROLE_CHECK_TIMEOUT_MS },
		RuntimeRoleCheck,
	],
})
export class DbModule implements OnModuleDestroy {
	public constructor(@Inject(DB) private readonly db: Db) {}

	// `app.close()` and the shutdown hooks (`enableShutdownHooks`) end the pool's connections.
	public async onModuleDestroy(): Promise<void> {
		await closeDb(this.db);
	}
}
