/* oxlint-disable import/max-dependencies -- the root module puts every module of the app together */
import { Global, HttpStatus, Inject, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import type { ApiError } from '@wegweiser/shared';

import { AuditModule } from '#/audit/audit.module';
import { AuthModule } from '#/auth/auth.module';
import { ClockModule } from '#/common/clock';
import { APP_CONFIG, type AppConfig, readConfig } from '#/config';
import { ContactController } from '#/contact/contact.controller';
import { DbModule } from '#/db/db.module';
import { FieldsModule } from '#/fields/fields.module';
import { HealthController } from '#/health/health.controller';
import { IdentityController } from '#/identity/identity.controller';
import { JobsModule } from '#/jobs/jobs.module';
import { MailModule } from '#/mail/mail.module';
import { MaintenanceModule } from '#/maintenance/maintenance.module';
import { NotificationsModule } from '#/notifications/notifications.module';
import { ProjectsModule } from '#/projects/projects.module';
import { ProvidersModule } from '#/providers/providers.module';
import { RetentionModule } from '#/retention/retention.module';
import { StorageModule } from '#/storage/storage.module';
import { TasksModule } from '#/tasks/tasks.module';
import { UsersModule } from '#/users/users.module';

const NOT_FOUND: ApiError = { error: 'not_found' };

// Global, so that `DbModule` and later feature modules can inject `APP_CONFIG`.
@Global()
@Module({
	controllers: [ContactController, HealthController, IdentityController],
	exports: [APP_CONFIG],
	imports: [
		ClockModule,
		DbModule,
		AuthModule,
		AuditModule,
		FieldsModule,
		JobsModule,
		MailModule,
		MaintenanceModule,
		NotificationsModule,
		ProjectsModule,
		ProvidersModule,
		RetentionModule,
		StorageModule,
		TasksModule,
		UsersModule,
		// The Docker image serves the web build itself (`WEB_DIST_DIR`): its files as they are, and
		// `index.html` for every other GET outside `/api`, so the Angular router handles deep links.
		// Without the variable (Vercel, and the tests by default) nothing is served from disk.
		ServeStaticModule.forRootAsync({
			inject: [APP_CONFIG],
			useFactory: (config: AppConfig) =>
				config.webDistDir === undefined
					? []
					: [{ exclude: ['/api/{*path}'], rootPath: config.webDistDir }],
		}),
	],
	providers: [
		{
			provide: APP_CONFIG,
			// The app reads its environment only through `readConfig`.
			// oxlint-disable-next-line node/no-process-env
			useFactory: () => readConfig(process.env),
		},
	],
})
export class AppModule implements OnApplicationBootstrap {
	// Explicit token: injection must not depend on emitted decorator metadata, which the compiler
	// of the host (Vercel) may not emit.
	public constructor(@Inject(HttpAdapterHost) private readonly adapterHost: HttpAdapterHost) {}

	/**
	 * Answers what nothing else answered with the JSON 404. Nest's own 404 covers only paths below
	 * the `api` prefix, so any other path the web build does not serve would get Express's HTML
	 * error page. Bootstrap hooks run after the routes, the web build and Nest's handlers are in
	 * place, so this handler comes last.
	 */
	public onApplicationBootstrap(): void {
		const { httpAdapter } = this.adapterHost;
		// An application context (the first-admin command) has no HTTP server: there, the adapter is
		// `null` (`NestFactory`) or `undefined` (Nest's testing module), whatever its type says.
		// oxlint-disable-next-line typescript/no-unnecessary-condition -- see above
		if (httpAdapter === null || httpAdapter === undefined) return;
		httpAdapter.use((_request: unknown, response: unknown) => {
			httpAdapter.reply(response, NOT_FOUND, HttpStatus.NOT_FOUND);
		});
	}
}
