import type { Role } from '#/roles';

export type FormOfAddress = 'du' | 'Sie';

// "du" for the board, "Sie" for everyone else.
export function formOfAddress(roles: readonly Role[]): FormOfAddress {
	return roles.includes('board') ? 'du' : 'Sie';
}
