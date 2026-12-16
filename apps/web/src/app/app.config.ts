import { provideHttpClient } from '@angular/common/http';
import type { ApplicationConfig } from '@angular/core';
import { inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';

import { routes } from '#/app.routes';
import { ThemeApplier } from '#/settings/theme-applier';

export const appConfig: ApplicationConfig = {
	providers: [
		provideBrowserGlobalErrorListeners(),
		provideHttpClient(),
		provideRouter(routes),
		// Applies the saved theme and text size, and follows the system theme.
		provideAppInitializer(() => {
			inject(ThemeApplier);
		}),
	],
};
