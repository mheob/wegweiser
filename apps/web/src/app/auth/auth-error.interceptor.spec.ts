import {
	HttpClient,
	HttpErrorResponse,
	provideHttpClient,
	withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_PATHS } from '@wegweiser/shared';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { AuthActions } from '#/auth/auth-actions';
import { authErrorInterceptor } from '#/auth/auth-error.interceptor';
import { SessionStore } from '#/auth/session-store';
import { FakeAuthActions } from '#/auth/testing/fake-auth-actions';

describe(authErrorInterceptor, () => {
	let http: HttpTestingController;
	let client: HttpClient;
	let navigate: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(withInterceptors([authErrorInterceptor])),
				provideHttpClientTesting(),
				provideRouter([]),
				{ provide: AuthActions, useClass: FakeAuthActions },
			],
		});
		http = TestBed.inject(HttpTestingController);
		client = TestBed.inject(HttpClient);
		navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
	});

	afterEach(() => {
		http.verify();
	});

	/**
	 * Sends a request that fails, and returns the status the caller still sees.
	 *
	 * @param url - The URL.
	 * @param status - The status of the answer.
	 * @param body - The body of the answer.
	 * @returns The status of the error that reaches the caller.
	 */
	async function fail(url: string, status: number, body: object | string): Promise<number | null> {
		const seen = firstValueFrom(client.get(url));
		http.expectOne(url).flush(body, { status, statusText: 'Error' });
		try {
			await seen;
			return null;
		} catch (error) {
			return error instanceof HttpErrorResponse ? error.status : null;
		}
	}

	it('goes to the sign-in page on a 401 and forgets the person', async () => {
		const store = TestBed.inject(SessionStore);

		await expect(fail('/api/users', 401, { error: 'unauthenticated' })).resolves.toBe(401);

		expect(navigate).toHaveBeenCalledWith('/anmelden');
		expect(store.status()).toBe('signed-out');
	});

	it('leaves a 401 on the me request to the store', async () => {
		await expect(fail(API_PATHS.me, 401, { error: 'unauthenticated' })).resolves.toBe(401);

		expect(navigate).not.toHaveBeenCalled();
	});

	it('leaves a 401 of the sign-in routes to the page', async () => {
		await expect(
			fail('/api/auth/sign-in/email', 401, { code: 'INVALID_EMAIL_OR_PASSWORD' }),
		).resolves.toBe(401);

		expect(navigate).not.toHaveBeenCalled();
	});

	it('goes to the setup page on a 403 setup_required', async () => {
		await expect(fail('/api/users', 403, { error: 'setup_required' })).resolves.toBe(403);

		expect(navigate).toHaveBeenCalledWith('/einrichten');
	});

	it.each([
		[403, 'session_not_fresh'],
		[403, 'forbidden'],
		[409, 'password_exists'],
	])('passes %i %s to the caller untouched', async (status, error) => {
		await expect(fail(API_PATHS.accountPassword, status, { error })).resolves.toBe(status);

		expect(navigate).not.toHaveBeenCalled();
	});
});
