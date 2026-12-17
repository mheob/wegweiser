import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { toNodeHandler } from 'better-auth/node';
import type { Express } from 'express';
import helmet from 'helmet';

import { AUTH, type Auth } from '#/auth/auth';
import { MAX_BODY_BYTES, limitAuthBody } from '#/body-limit';
import { ApiExceptionFilter } from '#/common/api-exception.filter';
import { setApiResponseHeaders, setSecurityHeaders } from '#/security-headers';

/**
 * Mounts Better Auth below `/api/auth`, then the body parsers for Nest's routes. Better Auth reads
 * its own request bodies, so its handler must come first, behind the same size limit. A larger body
 * gets 413.
 *
 * @param app - The app, created with `bodyParser: false`.
 */
function mountAuthAndBodyParsers(app: NestExpressApplication): void {
	// A route, not `use`: Better Auth needs the full path in `req.url`.
	const server: Express = app.getHttpAdapter().getInstance();
	server.all('/api/auth/*splat', limitAuthBody, toNodeHandler(app.get<Auth>(AUTH)));
	app.useBodyParser('json', { limit: MAX_BODY_BYTES });
	app.useBodyParser('urlencoded', { extended: false, limit: MAX_BODY_BYTES });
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
