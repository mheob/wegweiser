import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { I18n, MESSAGE_LOADER } from '#/i18n/i18n';
import { uncachedLoader } from '#/i18n/testing/uncached-loader';
import { I18nTitleStrategy } from '#/i18n/title-strategy';
import { SETTINGS_STORAGE } from '#/settings/settings-store';

@Component({ template: '' })
class Page {}

describe(I18nTitleStrategy, () => {
	let router: Router;

	beforeEach(() => {
		document.title = '';
		document.documentElement.lang = 'de';
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: null },
				{ provide: MESSAGE_LOADER, useValue: uncachedLoader },
				provideRouter([
					{ component: Page, path: 'beirat', title: 'roles.board' },
					{ children: [{ component: Page, path: 'inner', title: 'roles.owner' }], path: 'outer' },
					{ component: Page, path: 'untitled' },
				]),
				{ provide: TitleStrategy, useClass: I18nTitleStrategy },
			],
		});
		router = TestBed.inject(Router);
	});

	it('sets the title in the current language and again after a switch', async () => {
		await router.navigateByUrl('/beirat');
		await TestBed.inject(I18n).use('de');
		TestBed.tick();

		expect(document.title).toBe('Beirat');

		await TestBed.inject(I18n).use('en');
		TestBed.tick();

		expect(document.title).toBe('Advisory board');
	});

	it('uses the title of the deepest route', async () => {
		await router.navigateByUrl('/outer/inner');
		TestBed.tick();

		expect(document.title).toBe('Eigentümer');
	});

	it('leaves the title as it is when a route has none', async () => {
		await router.navigateByUrl('/beirat');
		TestBed.tick();
		await router.navigateByUrl('/untitled');
		TestBed.tick();

		expect(document.title).toBe('Beirat');
	});

	it('shows a text that is not a message key as it is', async () => {
		// Routes that are not migrated yet still carry their German title as the text.
		router.resetConfig([{ component: Page, path: 'alt', title: 'Anmelden – WEGweiser' }]);
		await router.navigateByUrl('/alt');
		TestBed.tick();

		expect(document.title).toBe('Anmelden – WEGweiser');
	});
});
