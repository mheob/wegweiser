import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { toNodeHandler } from 'better-auth/node';
import type { Express, Request, Response } from 'express';
import helmet from 'helmet';

import { AUTH, type Auth } from '#/auth/auth';
import { logAuthFailure } from '#/auth/auth-logger';
import { MAX_BODY_BYTES, limitAuthBody, parsedBodies } from '#/body-limit';
import { ApiExceptionFilter } from '#/common/api-exception.filter';
import { setApiResponseHeaders, setSecurityHeaders } from '#/security-headers';

// Better Auth's error format `{ code, message }`, as every answer below `/api/auth`.
const INTERNAL_ERROR = { code: 'INTERNAL_SERVER_ERROR', message: 'Internal Server Error' };
const INTERNAL_SERVER_ERROR = 500;

/**
 * Better Auth's Node handler, with a catch for what escapes it: an unexpected error in a route
 * (`onAPIError.throw`) or in the rate limit before it. Without the catch, Express's final handler
 * would print the error's stack, whose first line holds its message, and a message of Drizzle holds
 * the query's parameters.
 *
 * @param auth - The app's Better Auth instance.
 * @returns The request handler.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Better Auth's instance
function authHandler(auth: Auth): (request: Request, response: Response) => Promise<void> {
	const handle = toNodeHandler(auth);
	return async (request, response) => {
		try {
			await handle(request, response);
		} catch (error) {
			logAuthFailure(error);
			if (response.headersSent) {
				response.end();
				return;
			}
			response.status(INTERNAL_SERVER_ERROR).json(INTERNAL_ERROR);
		}
	};
}

/**
 * Mounts Better Auth below `/api/auth`, then the body parsers for Nest's routes. Better Auth reads
 * its own request bodies, so its handler must come first, behind the same size limit. A larger body
 * gets 413. The parsers leave uploads alone (`body-limit.ts`).
 *
 * @param app - The app, created with `bodyParser: false`.
 */
function mountAuthAndBodyParsers(app: NestExpressApplication): void {
	// A route, not `use`: Better Auth needs the full path in `req.url`.
	const server: Express = app.getHttpAdapter().getInstance();
	server.all('/api/auth/*splat', limitAuthBody, authHandler(app.get<Auth>(AUTH)));
	app.useBodyParser('json', { limit: MAX_BODY_BYTES, type: parsedBodies('application/json') });
	app.useBodyParser('urlencoded', {
		extended: false,
		limit: MAX_BODY_BYTES,
		type: parsedBodies('application/x-www-form-urlencoded'),
	});
}

/**
 * Sets up everything besides the module itself, for `main.ts`, `vercel.ts` and the tests alike.
 *
 * The order of the middleware matters: the headers first, then Better Auth below `/api/auth`, which
 * reads its own request bodies, then the body parsers. Nest's routes follow at `init()`. So the app
 * must be created with `bodyParser: false`.
 *
 * @param app - The app, created with `bodyParser: false`, before `init()` or `listen()`.
 */
export function configureApp(app: NestExpressApplication): void {
	app.setGlobalPrefix('api');
	// The headers that Vercel's CDN sends as well come from `SECURITY_HEADERS` alone, so helmet leaves
	// them out (its own HSTS would add `includeSubDomains`); its other defaults stay. The Content
	// Security Policy arrives with the web app's needs (stage 1b). There is no CORS: never call
	// `enableCors`, the app and the API share one origin.
	app.use(
		helmet({
			contentSecurityPolicy: false,
			crossOriginOpenerPolicy: false,
			crossOriginResourcePolicy: false,
			frameguard: false,
			referrerPolicy: false,
			strictTransportSecurity: false,
			xContentTypeOptions: false,
		}),
	);
	app.use(setSecurityHeaders);
	app.use('/api', setApiResponseHeaders);
	mountAuthAndBodyParsers(app);
	app.useGlobalPipes(new StandardSchemaValidationPipe());
	app.useGlobalFilters(new ApiExceptionFilter());
	app.enableShutdownHooks();
}
