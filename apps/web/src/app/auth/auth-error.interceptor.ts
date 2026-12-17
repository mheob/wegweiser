/* oxlint-disable typescript/prefer-readonly-parameter-types -- Angular's request type is a mutable class */
import type { HttpInterceptorFn } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { API_PATHS } from '@wegweiser/shared';
import { catchError } from 'rxjs';

import { SessionStore } from '#/auth/session-store';

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;

/**
 * Whether a 401 on this URL means the session is gone. `/api/me` is how the store asks whether there
 * is one, and `/api/auth/` answers for the sign-in itself (a wrong password is a 401 there).
 *
 * @param url - The URL of the request.
 * @returns `true` for a call whose 401 ends the session.
 */
function endsSession(url: string): boolean {
	return url.startsWith('/api/') && !url.startsWith(API_PATHS.me) && !url.startsWith('/api/auth/');
}

/**
 * @param body - The body of a failed response.
 * @returns Whether it is `{ error: 'setup_required' }`.
 */
function isSetupRequired(body: unknown): boolean {
	return (
		typeof body === 'object' && body !== null && 'error' in body && body.error === 'setup_required'
	);
}

// Takes a person to the right page when the API says their session ended (401) or their setup is open
// (403 `setup_required`). Every other error, a 403 `session_not_fresh` or `forbidden` and any 409
// included, goes to the caller untouched. The error always continues to the caller.
export const authErrorInterceptor: HttpInterceptorFn = (request, next) => {
	const store = inject(SessionStore);
	const router = inject(Router);
	return next(request).pipe(
		catchError(async (failure: unknown) => {
			if (failure instanceof HttpErrorResponse) {
				if (failure.status === HTTP_UNAUTHORIZED && endsSession(request.url)) {
					store.clear();
					await router.navigateByUrl('/anmelden');
				} else if (failure.status === HTTP_FORBIDDEN && isSetupRequired(failure.error)) {
					await router.navigateByUrl('/einrichten');
				}
			}
			throw failure;
		}),
	);
};
