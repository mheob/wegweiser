import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module.js';
import { APP_CONFIG, type AppConfig } from './config.js';
import { configureApp } from './configure-app.js';

// The entry point on Vercel and in the Docker image alike.
async function bootstrap(): Promise<void> {
	const app = await NestFactory.create(AppModule);
	configureApp(app);
	await app.listen(app.get<AppConfig>(APP_CONFIG).port);
}

await bootstrap();
