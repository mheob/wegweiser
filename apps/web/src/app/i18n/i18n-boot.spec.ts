import { TestBed } from '@angular/core/testing';
import type { getTranslator } from '@wegweiser/shared';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { I18n, MESSAGE_LOADER } from '#/i18n/i18n';
import { SETTINGS_STORAGE } from '#/settings/settings-store';

// English must not be loaded yet here, as on a fresh page. The translator cache of the shared
// package is module state, so this relies on `"isolate": true` for the unit tests in `angular.json`:
// every spec file gets its own module registry.
describe(I18n, () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it('puts html lang back to the shown language when the stored one cannot load', async () => {
		localStorage.setItem('wg.settings', '{"language":"en"}');
		// The boot script leaves the stored language on the page before the app starts.
		document.documentElement.lang = 'en';
		TestBed.configureTestingModule({
			providers: [
				{ provide: SETTINGS_STORAGE, useValue: localStorage },
				{
					provide: MESSAGE_LOADER,
					useValue: vi.fn<typeof getTranslator>().mockRejectedValue(new Error('offline')),
				},
			],
		});
		const i18n = TestBed.inject(I18n);

		await i18n.init();

		expect(i18n.locale()).toBe('de');
		expect(document.documentElement.lang).toBe('de');
	});
});
