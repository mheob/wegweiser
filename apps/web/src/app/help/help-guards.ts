/* oxlint-disable typescript/prefer-readonly-parameter-types -- Angular's router types are mutable */
import { inject } from '@angular/core';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { Router } from '@angular/router';
import { findGuide } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { HelpAccess } from '#/help/help-access';

/**
 * Matches the help routes inside the shell: signed in with a complete setup. Everyone else falls
 * through to the plain layout with the same paths, which shows public help only.
 *
 * @returns `true` for a person inside the app.
 */
export async function helpInShellMatch(): Promise<boolean> {
	const store = inject(SessionStore);
	if (store.status() === 'loading') await store.refresh();
	return store.me()?.setupComplete === true;
}

/**
 * Lets a guide page open for a person who may use the guide. An unknown guide goes to the overview;
 * a signed-out visitor of a guide that is not public goes to the sign-in page, which brings them
 * back; a signed-in person without the permission goes to the start page, as from the page the
 * guide explains.
 *
 * @param route - The guide route, with the `guide` parameter.
 * @returns `true`, or where to go instead.
 */
export function guideGuard(
	route: Pick<ActivatedRouteSnapshot, 'params'>,
): ReturnType<Router['createUrlTree']> | true {
	const router = inject(Router);
	const access = inject(HelpAccess);
	const id: unknown = route.params['guide'];
	const guide = typeof id === 'string' ? findGuide(id) : undefined;
	if (guide === undefined) return router.createUrlTree(['/hilfe']);
	if (access.canSee(guide)) return true;
	return access.member()
		? router.createUrlTree(['/'])
		: router.createUrlTree(['/anmelden'], { queryParams: { ziel: `/hilfe/${guide.id}` } });
}
