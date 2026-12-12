import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import helmet from 'helmet';

import { ApiExceptionFilter } from './common/api-exception.filter.js';

/**
 * Sets up everything besides the module itself, for `main.ts` and the tests alike.
 *
 * @param app - The app, before `init()` or `listen()`.
 */
export function configureApp(app: INestApplication): void {
	app.setGlobalPrefix('api');
	// The Content Security Policy arrives with the web app's needs (stage 1b).
	app.use(helmet({ contentSecurityPolicy: false }));
	app.useGlobalPipes(new StandardSchemaValidationPipe());
	app.useGlobalFilters(new ApiExceptionFilter());
	app.enableShutdownHooks();
}
