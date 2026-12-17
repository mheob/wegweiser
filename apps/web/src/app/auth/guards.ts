/* oxlint-disable typescript/prefer-readonly-parameter-types -- Angular's router types and the store are mutable classes */
import { inject } from '@angular/core';
import type {
	ActivatedRouteSnapshot,
	RouterStateSnapshot,
	UrlSegment,
	UrlTree,
} from '@angular/router';
import { Router } from '@angular/router';
import type { AppPermission } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { returnedLinked } from '#/auth/sso-return';

/** What a guard gets of the route: `canActivate` a state with the URL, `canMatch` the segments. */
type GuardTarget = RouterStateSnapshot | readonly UrlSegment[];

/**
 * The URL a guard protects, to return to it after the sign-in.
 *
 * @param target - The second argument of the guard.
 * @returns The URL, starting with `/`.
 */
function targetUrl(target: GuardTarget): string {
	if ('url' in target) return target.url;
	return `/${target.map((segment) => segment.path).join('/')}`;
}

/**
 * Loads the person once while the store has not answered yet.
 *
 * @param store - The session store.
 * @returns When the store has an answer.
 */
async function ensureLoaded(store: SessionStore): Promise<void> {
	if (store.status() === 'loading') await store.refresh();
}

/**
 * Sends a signed-out person to the sign-in page, which brings them back afterwards.
 *
 * @param _route - The route (unused).
 * @param target - The state (`canActivate`) or the segments (`canMatch`).
 * @returns `true` when signed in, else the sign-in page with `ziel`.
 */
export async function signedInGuard(_route: object, target: GuardTarget): Promise<UrlTree | true> {
	const store = inject(SessionStore);
	const router = inject(Router);
	await ensureLoaded(store);
	if (store.status() === 'signed-in') return true;
	const ziel = targetUrl(target);
	return router.createUrlTree(['/anmelden'], ziel === '/' ? {} : { queryParams: { ziel } });
}

/**
 * Sends a person whose setup is open to the setup page; a signed-out person to the sign-in page.
 *
 * @returns `true` when the setup is complete.
 */
export async function setupDoneGuard(): Promise<UrlTree | true> {
	const store = inject(SessionStore);
	const router = inject(Router);
	await ensureLoaded(store);
	const me = store.me();
	if (me === null) return router.createUrlTree(['/anmelden']);
	return me.setupComplete ? true : router.createUrlTree(['/einrichten']);
}

/**
 * Keeps people with a complete setup away from the setup page. Only the return from a Google or
 * Microsoft account linked there passes (`?verknuepft=1`): the link completed the setup, and the page
 * shows it.
 *
 * @param route - The route, with its query.
 * @returns `true` while the setup is open, and on the return from a link.
 */
export async function setupPendingGuard(
	route: Pick<ActivatedRouteSnapshot, 'queryParamMap'>,
): Promise<UrlTree | true> {
	const store = inject(SessionStore);
	const router = inject(Router);
	await ensureLoaded(store);
	if (store.me()?.setupComplete !== true || returnedLinked(route.queryParamMap)) return true;
	return router.createUrlTree(['/']);
}

/**
 * Keeps signed-in people away from the sign-in page.
 *
 * @returns `true` while signed out.
 */
export async function signedOutGuard(): Promise<UrlTree | true> {
	const store = inject(SessionStore);
	const router = inject(Router);
	await ensureLoaded(store);
	return store.status() === 'signed-in' ? router.createUrlTree(['/']) : true;
}

/**
 * Builds the guard of a page for one app permission. The API checks it again.
 *
 * @param permission - The permission the page needs.
 * @returns A guard that sends everyone else to the overview.
 */
export function permissionGuard(permission: AppPermission): () => Promise<UrlTree | true> {
	return async () => {
		const store = inject(SessionStore);
		const router = inject(Router);
		await ensureLoaded(store);
		return store.can(permission) ? true : router.createUrlTree(['/']);
	};
}
