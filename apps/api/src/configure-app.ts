import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import helmet from 'helmet';

import { ApiExceptionFilter } from '#/common/api-exception.filter';
import { setApiResponseHeaders, setSecurityHeaders } from '#/security-headers';

/**
 * Sets up everything besides the module itself, for `main.ts` and the tests alike.
 *
 * @param app - The app, before `init()` or `listen()`.
 */
export function configureApp(app: INestApplication): void {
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
	app.useGlobalPipes(new StandardSchemaValidationPipe());
	app.useGlobalFilters(new ApiExceptionFilter());
	app.enableShutdownHooks();
}
