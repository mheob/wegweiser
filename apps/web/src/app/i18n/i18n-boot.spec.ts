import { TestBed } from '@angular/core/testing';
import type { getTranslator, Locale, Translator } from '@wegweiser/shared';
import { createTranslator, germanTranslator } from '@wegweiser/shared';
import { firstValueFrom, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { I18n, INIT_TIMEOUT_MS, MESSAGE_LOADER } from '#/i18n/i18n';
import { SETTINGS_STORAGE } from '#/settings/settings-store';

const ENGLISH = createTranslator('en', { 'roles.board': 'Advisory board' });

/**
 * Starts the service with English stored and a loader that holds the English file back.
 *
 * @returns The service, and the subject that delivers the English file.
 */
function slowEnglish(): { arrive: Subject<Translator>; i18n: I18n } {
	vi.useFakeTimers();
	localStorage.setItem('wg.settings', '{"language":"en"}');
	document.documentElement.lang = 'en';
	const arrive = new Subject<Translator>();
	const loader = vi.fn<typeof getTranslator>(async (locale: Locale): Promise<Translator> =>
		locale === 'de' ? germanTranslator : firstValueFrom(arrive),
	);
	TestBed.configureTestingModule({
		providers: [
			{ provide: SETTINGS_STORAGE, useValue: localStorage },
			{ provide: MESSAGE_LOADER, useValue: loader },
		],
	});
	return { arrive, i18n: TestBed.inject(I18n) };
}

// English must not be loaded yet here, as on a fresh page. The translator cache of the shared
// package is module state, so this relies on `"isolate": true` for the unit tests in `angular.json`:
// every spec file gets its own module registry.
describe(I18n, () => {
	beforeEach(() => {
		localStorage.clear();
	});

	afterEach(() => {
		vi.useRealTimers();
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

	describe('a stored language that is slow to load', () => {
		it('keeps the start waiting until the time is up', async () => {
			const { i18n } = slowEnglish();
			const init = i18n.init();

			await vi.advanceTimersByTimeAsync(TestBed.inject(INIT_TIMEOUT_MS) - 1);

			await expect(Promise.race([init, Promise.resolve('waiting')])).resolves.toBe('waiting');

			await vi.advanceTimersByTimeAsync(1);

			await expect(init).resolves.toBeUndefined();
			expect(i18n.locale()).toBe('de');
			expect(document.documentElement.lang).toBe('de');
		});

		it('applies the language when the file arrives after the start', async () => {
			const { arrive, i18n } = slowEnglish();
			const init = i18n.init();
			await vi.advanceTimersByTimeAsync(TestBed.inject(INIT_TIMEOUT_MS));
			await init;

			arrive.next(ENGLISH);
			await vi.advanceTimersByTimeAsync(0);

			expect(i18n.locale()).toBe('en');
			expect(i18n.translate('roles.board')).toBe('Advisory board');
			expect(document.documentElement.lang).toBe('en');
		});

		it('does not let a late file undo a later choice', async () => {
			const { arrive, i18n } = slowEnglish();
			const init = i18n.init();
			await vi.advanceTimersByTimeAsync(TestBed.inject(INIT_TIMEOUT_MS));
			await init;

			await i18n.use('de');
			arrive.next(ENGLISH);
			await vi.advanceTimersByTimeAsync(0);

			expect(i18n.locale()).toBe('de');
			expect(document.documentElement.lang).toBe('de');
		});

		it('leaves no timer behind when the language loads in time', async () => {
			const { arrive, i18n } = slowEnglish();
			const init = i18n.init();
			arrive.next(ENGLISH);
			await init;

			expect(i18n.locale()).toBe('en');
			expect(vi.getTimerCount()).toBe(0);
		});
	});
});
