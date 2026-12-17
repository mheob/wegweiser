import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { convertToParamMap, provideRouter, Router, UrlSegment, UrlTree } from '@angular/router';
import type { MeResponse } from '@wegweiser/shared';
import { API_PATHS } from '@wegweiser/shared';
import { assert, afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { AuthActions } from '#/auth/auth-actions';
import {
	permissionGuard,
	setupDoneGuard,
	setupPendingGuard,
	signedInGuard,
	signedOutGuard,
} from '#/auth/guards';
import { SessionStore } from '#/auth/session-store';
import { BOARD_ME } from '#/auth/testing/example-people';
import { FakeAuthActions } from '#/auth/testing/fake-auth-actions';

describe('guards', () => {
	let http: HttpTestingController;
	let router: Router;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([]),
				{ provide: AuthActions, useClass: FakeAuthActions },
			],
		});
		http = TestBed.inject(HttpTestingController);
		router = TestBed.inject(Router);
	});

	afterEach(() => {
		http.verify();
	});

	/**
	 * Lets the store answer `/api/me` before a guard runs.
	 *
	 * @param me - The person, or `null` for a 401.
	 */
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data
	async function answerMe(me: MeResponse | null): Promise<void> {
		const done = TestBed.inject(SessionStore).refresh();
		const request = http.expectOne(API_PATHS.me);
		if (me === null) {
			request.flush({ error: 'unauthenticated' }, { status: 401, statusText: 'Unauthorized' });
		} else {
			request.flush(me);
		}
		await done;
	}

	/**
	 * @param result - What a guard returned.
	 * @returns The URL of the redirect.
	 */
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a router type, a mutable class
	function redirectOf(result: UrlTree | boolean): string {
		assert(result instanceof UrlTree);
		return router.serializeUrl(result);
	}

	it('sends a signed-out person to the sign-in page and remembers the target', async () => {
		await answerMe(null);

		const result = await TestBed.runInInjectionContext(async () =>
			signedInGuard({}, [new UrlSegment('personen', {})]),
		);

		expect(redirectOf(result)).toBe(`/anmelden?ziel=${encodeURIComponent('/personen')}`);
	});

	it('loads the person first while the store has not answered', async () => {
		const result = TestBed.runInInjectionContext(async () => signedInGuard({}, []));
		http.expectOne(API_PATHS.me).flush(BOARD_ME);

		await expect(result).resolves.toBe(true);
	});

	it('sends a person whose setup is open to the setup page', async () => {
		await answerMe({ ...BOARD_ME, setupComplete: false });

		const result = await TestBed.runInInjectionContext(async () => setupDoneGuard());

		expect(redirectOf(result)).toBe('/einrichten');
	});

	it('sends a person with a complete setup away from the setup page', async () => {
		await answerMe(BOARD_ME);

		const result = await TestBed.runInInjectionContext(async () =>
			setupPendingGuard({ queryParamMap: convertToParamMap({}) }),
		);

		expect(redirectOf(result)).toBe('/');
	});

	it('keeps a person on the setup page who has just linked an account there', async () => {
		await answerMe(BOARD_ME);

		const result = await TestBed.runInInjectionContext(async () =>
			setupPendingGuard({ queryParamMap: convertToParamMap({ verknuepft: '1' }) }),
		);

		expect(result).toBe(true);
	});

	it('keeps a person on the setup page while the setup is open', async () => {
		await answerMe({ ...BOARD_ME, setupComplete: false });

		const result = await TestBed.runInInjectionContext(async () =>
			setupPendingGuard({ queryParamMap: convertToParamMap({}) }),
		);

		expect(result).toBe(true);
	});

	it('sends a signed-in person away from the sign-in page', async () => {
		await answerMe(BOARD_ME);

		const result = await TestBed.runInInjectionContext(async () => signedOutGuard());

		expect(redirectOf(result)).toBe('/');
	});

	it('sends a person without the permission to the overview', async () => {
		await answerMe(BOARD_ME);

		const result = await TestBed.runInInjectionContext(permissionGuard('users.manage'));

		expect(redirectOf(result)).toBe('/');
	});
});
