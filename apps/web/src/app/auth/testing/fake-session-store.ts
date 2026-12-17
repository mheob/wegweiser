import { computed, signal } from '@angular/core';
import type { AppPermission, MeResponse } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';

/**
 * A provider that puts a person (or nobody) into `SessionStore` for a story or a spec, without a
 * request. `refresh` and `signOut` do nothing.
 *
 * @param me - The signed-in person, or `null` for signed out.
 * @returns A provider for `applicationConfig` or `TestBed`.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a story
export function provideFakeSession(me: MeResponse | null): {
	provide: typeof SessionStore;
	useValue: object;
} {
	const person = signal(me);
	return {
		provide: SessionStore,
		useValue: {
			address: computed(() => person()?.formOfAddress ?? 'Sie'),
			can: (permission: AppPermission) => person()?.permissions.includes(permission) ?? false,
			me: person.asReadonly(),
			refresh: async () => {
				await Promise.resolve();
			},
			signOut: async () => {
				await Promise.resolve();
			},
			status: computed(() => (person() === null ? 'signed-out' : 'signed-in')),
		},
	};
}
