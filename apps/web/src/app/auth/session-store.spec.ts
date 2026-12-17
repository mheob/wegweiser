import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { AuthActions } from '#/auth/auth-actions';
import { SessionStore } from '#/auth/session-store';
import { BOARD_ME } from '#/auth/testing/example-people';
import { FakeAuthActions } from '#/auth/testing/fake-auth-actions';

describe(SessionStore, () => {
	let http: HttpTestingController;
	let store: SessionStore;
	const fake = new FakeAuthActions();

	beforeEach(() => {
		fake.calls.length = 0;
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([]),
				{ provide: AuthActions, useValue: fake },
			],
		});
		http = TestBed.inject(HttpTestingController);
		store = TestBed.inject(SessionStore);
	});

	afterEach(() => {
		http.verify();
	});

	/**
	 * Answers the `/api/me` request that `signOut` sends once the server was asked to end the session.
	 *
	 * @param body - The body of the answer.
	 * @param status - The status of the answer.
	 */
	async function answerMeAfterSignOut(body: object, status = 200): Promise<void> {
		const request = await vi.waitFor(() => http.expectOne(API_PATHS.me));

		request.flush(body, { status, statusText: 'Answer' });
	}

	it('loads the person', async () => {
		const done = store.refresh();
		http.expectOne(API_PATHS.me).flush(BOARD_ME);
		await done;

		expect(store.status()).toBe('signed-in');
		expect(store.me()).toStrictEqual(BOARD_ME);
		expect(store.address()).toBe('du');
		expect(store.can('amounts.read')).toBe(true);
		expect(store.can('users.manage')).toBe(false);
	});

	it('is signed out on 401', async () => {
		const done = store.refresh();
		http
			.expectOne(API_PATHS.me)
			.flush({ error: 'unauthenticated' }, { status: 401, statusText: 'Unauthorized' });
		await done;

		expect(store.status()).toBe('signed-out');
		expect(store.me()).toBeNull();
		expect(store.address()).toBe('Sie');
	});

	it('is signed out when the body does not match the schema', async () => {
		const done = store.refresh();
		http.expectOne(API_PATHS.me).flush({ name: 'Erika Beispiel' });
		await done;

		expect(store.status()).toBe('signed-out');
	});

	it('shares one request between calls made at the same time', async () => {
		const first = store.refresh();
		const second = store.refresh();
		http.expectOne(API_PATHS.me).flush(BOARD_ME);
		await Promise.all([first, second]);

		expect(store.status()).toBe('signed-in');
	});

	it('signing out clears the person and goes to the sign-in page', async () => {
		const done = store.refresh();
		http.expectOne(API_PATHS.me).flush(BOARD_ME);
		await done;
		const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

		const out = store.signOut();
		await answerMeAfterSignOut({ error: 'unauthenticated' }, 401);
		await out;

		expect(fake.calls).toContain('signOut');
		expect(store.status()).toBe('signed-out');
		expect(navigate).toHaveBeenCalledWith('/anmelden');
	});

	it('stays signed in when the server did not end the session', async () => {
		const done = store.refresh();
		http.expectOne(API_PATHS.me).flush(BOARD_ME);
		await done;
		const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

		const out = store.signOut();
		await answerMeAfterSignOut(BOARD_ME);
		await out;

		expect(store.status()).toBe('signed-in');
		expect(navigate).not.toHaveBeenCalled();
	});
});
