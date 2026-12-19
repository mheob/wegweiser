import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { EffectiveTheme } from '#/settings/effective-theme';
import { SETTINGS_STORAGE, SettingsStore } from '#/settings/settings-store';
import { FakeMediaQuery } from '#/settings/testing/fake-media-query';

/**
 * Starts the service on a device with a color scheme.
 *
 * @param systemDark - Whether the device prefers dark.
 * @returns The fake media query, the store and the service.
 */
function start(systemDark: boolean): {
	media: FakeMediaQuery;
	store: SettingsStore;
	theme: EffectiveTheme;
} {
	const media = new FakeMediaQuery(systemDark);
	vi.stubGlobal('matchMedia', () => media);
	TestBed.configureTestingModule({
		providers: [{ provide: SETTINGS_STORAGE, useValue: null }],
	});
	const store = TestBed.inject(SettingsStore);
	const theme = TestBed.inject(EffectiveTheme);
	TestBed.tick();
	return { media, store, theme };
}

describe(EffectiveTheme, () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('is dark when the settings follow a dark device', () => {
		expect(start(true).theme.dark()).toBe(true);
	});

	it('follows a device change while on system', () => {
		const { media, theme } = start(true);
		media.fire(false);
		TestBed.tick();

		expect(theme.dark()).toBe(false);
	});

	it('is light after an explicit light choice on a dark device', () => {
		const { store, theme } = start(true);
		store.setTheme('light');
		TestBed.tick();

		expect(theme.dark()).toBe(false);
	});

	it('is dark after an explicit dark choice on a light device', () => {
		const { store, theme } = start(false);
		store.setTheme('dark');
		TestBed.tick();

		expect(theme.dark()).toBe(true);
	});

	it('follows the device back to dark after it went light', () => {
		const { media, theme } = start(true);
		media.fire(false);
		media.fire(true);
		TestBed.tick();

		expect(theme.dark()).toBe(true);
	});

	it('follows the device again when an explicit theme goes back to system', () => {
		const { store, theme } = start(true);
		store.setTheme('light');
		TestBed.tick();

		expect(theme.dark()).toBe(false);

		store.setTheme('system');
		TestBed.tick();

		expect(theme.dark()).toBe(true);
	});

	it('stops listening to the device when it is destroyed', () => {
		const { media, theme } = start(true);
		TestBed.resetTestingModule();
		media.fire(false);

		expect(theme.dark()).toBe(true);
	});
});
