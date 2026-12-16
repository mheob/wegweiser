import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { SETTINGS_STORAGE, SettingsStore } from '#/settings/settings-store';
import { ThemeApplier } from '#/settings/theme-applier';

/** A fake `MediaQueryList` for `(prefers-color-scheme: dark)` that tests can fire. */
class FakeMediaQuery extends EventTarget {
	public matches: boolean;

	public constructor(matches: boolean) {
		super();
		this.matches = matches;
	}

	/**
	 * Changes the match and fires `change`, like the browser does.
	 *
	 * @param matches - The new match.
	 */
	public fire(matches: boolean): void {
		this.matches = matches;
		this.dispatchEvent(new Event('change'));
	}
}

/**
 * Starts the applier with a system theme.
 *
 * @param systemDark - Whether the system prefers dark.
 * @returns The fake media query and the store.
 */
function start(systemDark: boolean): { media: FakeMediaQuery; store: SettingsStore } {
	const media = new FakeMediaQuery(systemDark);
	vi.stubGlobal('matchMedia', () => media);
	TestBed.configureTestingModule({
		providers: [{ provide: SETTINGS_STORAGE, useValue: null }],
	});
	const store = TestBed.inject(SettingsStore);
	TestBed.inject(ThemeApplier);
	TestBed.tick();
	return { media, store };
}

describe(ThemeApplier, () => {
	beforeEach(() => {
		delete document.documentElement.dataset['theme'];
		delete document.documentElement.dataset['textsize'];
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('resolves system to dark when the media query matches', () => {
		start(true);

		expect(document.documentElement.dataset['theme']).toBe('dark');
	});

	it('resolves system to light when the media query does not match', () => {
		start(false);

		expect(document.documentElement.dataset['theme']).toBe('light');
	});

	it('follows a system change while on system', () => {
		const { media } = start(true);
		media.fire(false);
		TestBed.tick();

		expect(document.documentElement.dataset['theme']).toBe('light');
	});

	it('ignores a system change when the theme is picked', () => {
		const { media, store } = start(true);
		store.setTheme('dark');
		media.fire(false);
		TestBed.tick();

		expect(document.documentElement.dataset['theme']).toBe('dark');
	});

	it('applies a picked theme', () => {
		const { store } = start(true);
		store.setTheme('light');
		TestBed.tick();

		expect(document.documentElement.dataset['theme']).toBe('light');
	});

	it('sets data-textsize only for large', () => {
		const { store } = start(false);
		store.setTextSize('large');
		TestBed.tick();

		expect(document.documentElement.dataset['textsize']).toBe('large');

		store.setTextSize('normal');
		TestBed.tick();

		expect(document.documentElement.dataset['textsize']).toBeUndefined();
	});
});
