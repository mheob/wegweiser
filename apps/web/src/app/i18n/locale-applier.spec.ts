import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { I18n, MESSAGE_LOADER } from '#/i18n/i18n';
import { LocaleApplier } from '#/i18n/locale-applier';
import { uncachedLoader } from '#/i18n/testing/uncached-loader';
import { SETTINGS_STORAGE, SettingsStore } from '#/settings/settings-store';

const KEY = 'roles.board';

/**
 * Starts the applier with a fake session.
 *
 * @param me - The person at the start, or `null` for signed out.
 * @returns The session to change and the services to look at.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a spec
function setup(me: typeof BOARD_ME | null): {
	i18n: I18n;
	session: FakeSession;
	settings: SettingsStore;
} {
	const session = new FakeSession(me);
	TestBed.configureTestingModule({
		providers: [
			{ provide: SETTINGS_STORAGE, useValue: null },
			{ provide: SessionStore, useValue: session },
			{ provide: MESSAGE_LOADER, useValue: uncachedLoader },
		],
	});
	TestBed.inject(LocaleApplier);
	return { i18n: TestBed.inject(I18n), session, settings: TestBed.inject(SettingsStore) };
}

describe(LocaleApplier, () => {
	beforeEach(() => {
		document.documentElement.lang = 'de';
	});

	it('applies the language and the form of address of the signed-in person', async () => {
		const { i18n, session, settings } = setup(null);
		const setForm = vi.spyOn(i18n, 'setForm');
		TestBed.tick();

		session.set({ ...BOARD_ME, locale: 'en' });
		await vi.waitFor(() => {
			TestBed.tick();

			expect(i18n.locale()).toBe('en');
		});

		expect(setForm).toHaveBeenLastCalledWith('du');
		expect(i18n.translate(KEY)).toBe('Advisory board');
		expect(settings.language()).toBe('en');
		expect(document.documentElement.lang).toBe('en');
	});

	it('takes over the form of address of the person', () => {
		const { i18n, session } = setup(BOARD_ME);
		const formUsed = vi.spyOn(i18n, 'setForm');
		TestBed.tick();

		expect(formUsed).toHaveBeenLastCalledWith('du');

		session.set(ADMIN_ME);
		TestBed.tick();

		expect(formUsed).toHaveBeenLastCalledWith('Sie');
	});

	it('goes back to Sie when signed out', () => {
		const { i18n, session } = setup(BOARD_ME);
		const formUsed = vi.spyOn(i18n, 'setForm');
		TestBed.tick();

		session.set(null);
		TestBed.tick();

		expect(formUsed).toHaveBeenLastCalledWith('Sie');
	});

	it('leaves the language alone when signed out', async () => {
		const { i18n, session, settings } = setup(null);
		settings.setLanguage('en');
		await i18n.use('en');
		const use = vi.spyOn(i18n, 'use');

		TestBed.tick();
		session.set(null);
		TestBed.tick();

		expect(use).not.toHaveBeenCalled();
		expect(i18n.locale()).toBe('en');
	});

	it('does not override a later choice when the person is reloaded with the same language', async () => {
		const { i18n, session } = setup(BOARD_ME);
		const use = vi.spyOn(i18n, 'use');
		TestBed.tick();
		await vi.waitFor(() => {
			expect(use).toHaveBeenCalledWith('de');
		});

		// The person picks English; the answer of a reload that started earlier still says German.
		await i18n.use('en');
		use.mockClear();
		session.set({ ...BOARD_ME });
		TestBed.tick();

		expect(use).not.toHaveBeenCalled();
		expect(i18n.locale()).toBe('en');
	});
});
