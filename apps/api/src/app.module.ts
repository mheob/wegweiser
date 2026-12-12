import { Global, Module } from '@nestjs/common';

import { APP_CONFIG, readConfig } from './config.js';
import { DbModule } from './db/db.module.js';
import { HealthController } from './health/health.controller.js';

// Global, so that `DbModule` and later feature modules can inject `APP_CONFIG`.
@Global()
@Module({
	controllers: [HealthController],
	exports: [APP_CONFIG],
	imports: [DbModule],
	providers: [
		{
			provide: APP_CONFIG,
			// The app reads its environment only through `readConfig`.
			// oxlint-disable-next-line node/no-process-env
			useFactory: () => readConfig(process.env),
		},
	],
})
export class AppModule {}
