import type { Role } from '@wegweiser/shared';
import type { Request } from 'express';

/** The signed-in person of a request, as `SessionGuard` found them. */
export interface Principal {
	readonly userId: string;
	/** In the order of `ROLES`. */
	readonly roles: readonly Role[];
	readonly setupComplete: boolean;
}

/** A request that `SessionGuard` let through. `principal` is unset on `@Public()` routes. */
export type PrincipalRequest = Request & { principal?: Principal };
