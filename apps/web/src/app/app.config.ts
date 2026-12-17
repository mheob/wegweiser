import { provideHttpClient, withInterceptors } from '@angular/common/http';
import type { ApplicationConfig } from '@angular/core';
import { inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';

import { routes } from '#/app.routes';
import { authErrorInterceptor } from '#/auth/auth-error.interceptor';
import { I18n } from '#/i18n/i18n';
import { ThemeApplier } from '#/settings/theme-applier';

export const appConfig: ApplicationConfig = {
	providers: [
		provideBrowserGlobalErrorListeners(),
		provideHttpClient(withInterceptors([authErrorInterceptor])),
		provideRouter(routes),
		// Applies the saved theme and text size, and follows the system theme.
		provideAppInitializer(() => {
			inject(ThemeApplier);
		}),
		// Loads the language of this device before the first page renders.
		provideAppInitializer(async () => inject(I18n).init()),
	],
};
