/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { Locale } from '@wegweiser/shared';
import { assert, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { AuthActions } from '#/auth/auth-actions';
import { InvitationPage } from '#/auth/invitation-page';
import { SessionStore } from '#/auth/session-store';
import { FakeAuthActions } from '#/auth/testing/fake-auth-actions';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { LocaleApi } from '#/i18n/locale-api';
import { SETTINGS_STORAGE } from '#/settings/settings-store';

/** A well-formed token of 43 characters, invented. */
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';

/**
 * Opens the page the way a link does and returns what happened, in order.
 *
 * @param storedLanguage - A language this device had stored before the page, or `null`.
 * @returns The page, the order of events, and the spy of the language save.
 */
async function openPage(storedLanguage: Locale | null = null): Promise<{
	events: string[];
	host: HTMLElement;
	save: ReturnType<typeof vi.fn<(locale: Locale) => Promise<boolean>>>;
	whenDone: () => Promise<void>;
}> {
	history.replaceState(null, '', `${location.pathname}#${TOKEN}`);
	localStorage.clear();
	if (storedLanguage !== null) {
		localStorage.setItem('wg.settings', JSON.stringify({ language: storedLanguage }));
	}
	const events: string[] = [];
	const session = new FakeSession(null);
	session.onRefresh = () => {
		events.push('refresh');
	};
	const save = vi.fn<(locale: Locale) => Promise<boolean>>(async (locale) => {
		await Promise.resolve();
		events.push(`save ${locale}`);
		return true;
	});
	class Actions extends FakeAuthActions {
		public override async acceptInvitation(): Promise<{ ok: true; value: undefined }> {
			await Promise.resolve();
			events.push('accept');
			return { ok: true, value: undefined };
		}
	}
	TestBed.configureTestingModule({
		providers: [
			{ provide: SETTINGS_STORAGE, useValue: localStorage },
			{ provide: AuthActions, useClass: Actions },
			{ provide: SessionStore, useValue: session },
			{ provide: LocaleApi, useValue: { save } },
			provideRouter([]),
		],
	});
	vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockImplementation(async (url) => {
		await Promise.resolve();
		events.push(`go ${String(url)}`);
		return true;
	});
	const fixture = TestBed.createComponent(InvitationPage);
	await fixture.whenStable();
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	return {
		events,
		host,
		save,
		whenDone: async () => {
			await vi.waitFor(() => {
				expect(events).toContain('go /einrichten');
			});
		},
	};
}

/**
 * @param host - The page.
 * @param locale - The language of the radio.
 * @returns The radio of the language.
 */
function radio(host: HTMLElement, locale: Locale): HTMLInputElement {
	const found = host.querySelector<HTMLInputElement>(`input[name="language"][value="${locale}"]`);
	assert(found !== null);
	return found;
}

/**
 * @param host - The page.
 * @returns The accept button.
 */
function acceptButton(host: HTMLElement): HTMLButtonElement {
	const found = host.querySelector<HTMLButtonElement>('button.wg-btn--primary');
	assert(found !== null);
	return found;
}

describe(InvitationPage, () => {
	beforeEach(() => {
		document.documentElement.lang = 'de';
	});

	it('saves a language picked on the page before the session is loaded', async () => {
		const { events, host, whenDone } = await openPage();
		radio(host, 'en').click();
		await vi.waitFor(() => {
			expect(document.documentElement.lang).toBe('en');
		});

		acceptButton(host).click();
		await whenDone();

		// The refresh then returns the picked language, so the applier shows the same one.
		expect(events).toStrictEqual(['accept', 'save en', 'refresh', 'go /einrichten']);
	});

	it('saves the last of two picks', async () => {
		const { events, host, whenDone } = await openPage();
		radio(host, 'en').click();
		await vi.waitFor(() => {
			expect(document.documentElement.lang).toBe('en');
		});
		radio(host, 'de').click();
		await vi.waitFor(() => {
			expect(document.documentElement.lang).toBe('de');
		});

		acceptButton(host).click();
		await whenDone();

		expect(events).toContain('save de');
		expect(events).not.toContain('save en');
	});

	it('leaves the invited language alone when nothing was picked', async () => {
		const { events, host, save, whenDone } = await openPage();

		acceptButton(host).click();
		await whenDone();

		expect(save).not.toHaveBeenCalled();
		expect(events).toStrictEqual(['accept', 'refresh', 'go /einrichten']);
	});

	it('does not count a language the device had stored before the page', async () => {
		const { host, save, whenDone } = await openPage('en');

		acceptButton(host).click();
		await whenDone();

		expect(save).not.toHaveBeenCalled();
	});

	it('keeps the invitation when the person comes back from the help', async () => {
		await openPage();

		expect(location.hash).toBe('');

		// The person opened the help and came back: the address has no fragment any more.
		const again = TestBed.createComponent(InvitationPage);
		await again.whenStable();
		const host: unknown = again.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('button.wg-btn--primary')).not.toBeNull();
		expect(host.querySelector('[role="alert"]')).toBeNull();
	});
});
