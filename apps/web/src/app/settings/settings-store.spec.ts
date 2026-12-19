import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { SETTINGS_STORAGE, SettingsStore } from '#/settings/settings-store';

const KEY = 'wg.settings';

/**
 * Creates the store.
 *
 * @param withStorage - Whether to provide `localStorage`; otherwise no storage is provided.
 * @returns The store.
 */
function createStore(withStorage = true): SettingsStore {
	TestBed.configureTestingModule({
		providers: [{ provide: SETTINGS_STORAGE, useValue: withStorage ? localStorage : null }],
	});
	return TestBed.inject(SettingsStore);
}

/** Stands in for a blocked storage. */
const blocked = (): never => {
	throw new Error('Storage blocked');
};

describe(SettingsStore, () => {
	beforeEach(() => {
		localStorage.clear();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('defaults to system and normal', () => {
		const store = createStore();

		expect(store.theme()).toBe('system');
		expect(store.textSize()).toBe('normal');
	});

	it('reads stored values', () => {
		localStorage.setItem(KEY, JSON.stringify({ textSize: 'large', theme: 'light' }));
		const store = createStore();

		expect(store.theme()).toBe('light');
		expect(store.textSize()).toBe('large');
	});

	it('persists changes', () => {
		const store = createStore();
		store.setTheme('dark');

		expect(localStorage.getItem(KEY)).toBe(
			'{"theme":"dark","textSize":"normal","language":null,"sidebar":"expanded"}',
		);

		store.setTextSize('large');

		expect(localStorage.getItem(KEY)).toBe(
			'{"theme":"dark","textSize":"large","language":null,"sidebar":"expanded"}',
		);
	});

	it('ignores invalid stored values', () => {
		localStorage.setItem(KEY, '{"theme":"pink","textSize":"huge"}');
		const store = createStore();

		expect(store.theme()).toBe('system');
		expect(store.textSize()).toBe('normal');
	});

	it('ignores unreadable stored text', () => {
		localStorage.setItem(KEY, 'not json');
		const store = createStore();

		expect(store.theme()).toBe('system');
	});

	it('keeps a chosen language', () => {
		const store = createStore();

		expect(store.language()).toBeNull();

		store.setLanguage('en');

		expect(store.language()).toBe('en');
		expect(localStorage.getItem(KEY)).toBe(
			'{"theme":"system","textSize":"normal","language":"en","sidebar":"expanded"}',
		);

		TestBed.resetTestingModule();

		expect(createStore().language()).toBe('en');
	});

	it('goes back to the browser language on null', () => {
		const store = createStore();
		store.setLanguage('en');
		store.setLanguage(null);

		expect(store.language()).toBeNull();
		expect(localStorage.getItem(KEY)).toBe(
			'{"theme":"system","textSize":"normal","language":null,"sidebar":"expanded"}',
		);
	});

	it('ignores an unknown stored language', () => {
		localStorage.setItem(KEY, '{"language":"xx"}');

		expect(createStore().language()).toBeNull();

		TestBed.resetTestingModule();
		localStorage.setItem(KEY, '{"language":"en"');

		expect(createStore().language()).toBeNull();
	});

	it('works without storage', () => {
		const store = createStore(false);
		store.setTheme('light');

		expect(store.theme()).toBe('light');
	});

	it('works with a storage that throws', () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
		const store = createStore();
		store.setTheme('light');
		store.setTextSize('large');

		expect(store.theme()).toBe('light');
		expect(store.textSize()).toBe('large');
	});

	it('defaults to an expanded sidebar', () => {
		expect(createStore().sidebar()).toBe('expanded');
	});

	it('keeps a collapsed sidebar on this device', () => {
		createStore().setSidebar('collapsed');

		expect(localStorage.getItem(KEY)).toBe(
			'{"theme":"system","textSize":"normal","language":null,"sidebar":"collapsed"}',
		);

		TestBed.resetTestingModule();

		expect(createStore().sidebar()).toBe('collapsed');
	});

	it('ignores an unknown stored sidebar state', () => {
		localStorage.setItem(KEY, '{"sidebar":"hidden"}');

		expect(createStore().sidebar()).toBe('expanded');
	});

	it('keeps the sidebar choice for the page when the storage throws', () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
		const store = createStore();
		store.setSidebar('collapsed');

		expect(store.sidebar()).toBe('collapsed');
	});
});
