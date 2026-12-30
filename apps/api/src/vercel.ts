import type { IncomingMessage, ServerResponse } from 'node:http';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Express } from 'express';

import { AppModule } from '#/app.module';
import { configureApp } from '#/configure-app';

// The entry of the Vercel Function. Only this file and `storage/blob-storage.ts` know Vercel. Its Node
// launcher imports `dist/vercel.js` from our own build output (`scripts/build-vercel-output.ts`) and
// calls its default export for every request; the Docker image and `pnpm dev` start `main.ts` instead.

/**
 * Creates the app like `main.ts` does, but initializes it instead of listening: Vercel owns the
 * server.
 *
 * Unlike `main.ts`, a failed start rejects (`abortOnError: false`) instead of ending the process,
 * which is Nest's default. In the Docker image, ending lets the container restart, the right recovery
 * there. In a function, the request fails with the error instead, and the next request tries again.
 *
 * @returns The initialized app.
 * @throws {Error} When the app cannot start, for example while a variable is missing.
 */
async function createNestApp(): Promise<NestExpressApplication> {
	// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- Nest's options class has only fields
	const app = await NestFactory.create<NestExpressApplication>(AppModule, {
		abortOnError: false,
		// The body parsers come from `configureApp`, after Better Auth's handler.
		bodyParser: false,
	});
	configureApp(app);
	await app.init();
	return app;
}

/** A Node request handler, as Vercel's Node launcher calls it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Node's request and response are streams
export type VercelHandler = (request: IncomingMessage, response: ServerResponse) => Promise<void>;

/**
 * Creates the request handler around an app that starts on the first request. The app stays for the
 * later requests of the same instance. When `createApp` rejects, the request fails with its error,
 * so Vercel answers 500 and logs it, and the next request starts the app again. This needs a
 * `createApp` that rejects instead of ending the process, as `createNestApp` does.
 *
 * @param createApp - Creates and initializes the app, without `listen()`.
 * @returns The handler.
 */
export function createHandler(createApp: () => Promise<NestExpressApplication>): VercelHandler {
	// oxlint-disable-next-line eslint/init-declarations -- no start until the first request
	let started: Promise<Express> | undefined;

	async function start(): Promise<Express> {
		const app = await createApp();
		return app.getHttpAdapter().getInstance();
	}

	async function express(): Promise<Express> {
		started ??= start();
		const starting = started;
		try {
			return await starting;
		} catch (error) {
			// Only the failed start is forgotten, never a newer one.
			if (started === starting) started = undefined;
			throw error;
		}
	}

	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Node's request and response are streams
	return async (request: IncomingMessage, response: ServerResponse) => {
		const app = await express();
		app(request, response);
	};
}

export default createHandler(createNestApp);
