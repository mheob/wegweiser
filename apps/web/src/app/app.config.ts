/* oxlint-disable typescript/prefer-readonly-parameter-types -- Angular's router types are mutable */
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import type { ApplicationConfig } from '@angular/core';
import { inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, TitleStrategy, withNavigationErrorHandler } from '@angular/router';

import { routes } from '#/app.routes';
import { authErrorInterceptor } from '#/auth/auth-error.interceptor';
import { I18n } from '#/i18n/i18n';
import { LocaleApplier } from '#/i18n/locale-applier';
import { I18nTitleStrategy } from '#/i18n/title-strategy';
import { ThemeApplier } from '#/settings/theme-applier';
import { guardFileDrops } from '#/shell/file-drop-guard';
import { openAgain, reloadOnMissingChunk, tabStorage } from '#/shell/reload-on-missing-chunk';

/**
 * @param url - The address to load as a new document.
 */
function openInThisTab(url: string): void {
	openAgain(url, location);
}

export const appConfig: ApplicationConfig = {
	providers: [
		provideBrowserGlobalErrorListeners(),
		provideHttpClient(withInterceptors([authErrorInterceptor])),
		provideRouter(
			routes,
			// Pages load when they are opened; after a deployment their old files are gone.
			// oxlint-disable-next-line promise/prefer-await-to-callbacks -- the router takes a handler
			withNavigationErrorHandler((error) => {
				reloadOnMissingChunk(error, openInThisTab, { network: navigator, storage: tabStorage() });
			}),
		),
		// A route `title` is a message key; the title follows the language.
		{ provide: TitleStrategy, useClass: I18nTitleStrategy },
		// Applies the saved theme and text size, and follows the system theme.
		provideAppInitializer(() => {
			inject(ThemeApplier);
		}),
		// A file dropped beside a drop zone does not replace the app.
		provideAppInitializer(() => {
			guardFileDrops(globalThis);
		}),
		// Loads the language of this device before the first page renders.
		provideAppInitializer(async () => inject(I18n).init()),
		// Applies the language of the signed-in person.
		provideAppInitializer(() => {
			inject(LocaleApplier);
		}),
	],
};
