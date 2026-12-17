import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from '#/app.module';
import { APP_CONFIG, type AppConfig } from '#/config';
import { configureApp } from '#/configure-app';

// The entry point of the Docker image and of `pnpm dev` and `pnpm start`: it listens on `PORT`. On
// Vercel, `vercel.ts` is the entry and Vercel owns the server.
async function bootstrap(): Promise<void> {
	// The body parsers come from `configureApp`, after Better Auth's handler.
	// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- Nest's options class has only fields
	const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
	configureApp(app);
	await app.listen(app.get<AppConfig>(APP_CONFIG).port);
}

await bootstrap();
