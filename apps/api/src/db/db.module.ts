import { Global, Inject, Module, type OnModuleDestroy } from '@nestjs/common';

import { APP_CONFIG, type AppConfig } from '../config.js';
import { DB, type Db, closeDb, createDb } from './client.js';

@Global()
@Module({
	exports: [DB],
	providers: [
		{
			inject: [APP_CONFIG],
			provide: DB,
			useFactory: (config: AppConfig) => createDb(config.databaseUrl),
		},
	],
})
export class DbModule implements OnModuleDestroy {
	public constructor(@Inject(DB) private readonly db: Db) {}

	// `app.close()` and the shutdown hooks (`enableShutdownHooks`) end the pool's connections.
	public async onModuleDestroy(): Promise<void> {
		await closeDb(this.db);
	}
}
