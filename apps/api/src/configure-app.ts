import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import helmet from 'helmet';

import { ApiExceptionFilter } from '#/common/api-exception.filter';
import { setSecurityHeaders } from '#/security-headers';

/**
 * Sets up everything besides the module itself, for `main.ts` and the tests alike.
 *
 * @param app - The app, before `init()` or `listen()`.
 */
export function configureApp(app: INestApplication): void {
	app.setGlobalPrefix('api');
	// The headers that Vercel's CDN sends as well come from `SECURITY_HEADERS` alone, so helmet leaves
	// them out. The Content Security Policy arrives with the web app's needs (stage 1b).
	app.use(
		helmet({
			contentSecurityPolicy: false,
			frameguard: false,
			referrerPolicy: false,
			xContentTypeOptions: false,
		}),
	);
	app.use(setSecurityHeaders);
	app.useGlobalPipes(new StandardSchemaValidationPipe());
	app.useGlobalFilters(new ApiExceptionFilter());
	app.enableShutdownHooks();
}
