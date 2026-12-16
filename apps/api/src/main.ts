import { NestFactory } from '@nestjs/core';

import { AppModule } from '#/app.module';
import { APP_CONFIG, type AppConfig } from '#/config';
import { configureApp } from '#/configure-app';

// The entry point of the Docker image and of `pnpm dev` and `pnpm start`: it listens on `PORT`. On
// Vercel, `vercel.ts` is the entry and Vercel owns the server.
async function bootstrap(): Promise<void> {
	const app = await NestFactory.create(AppModule);
	configureApp(app);
	await app.listen(app.get<AppConfig>(APP_CONFIG).port);
}

await bootstrap();
