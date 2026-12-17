import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';
import { passkeyClient } from '@better-auth/passkey/client';
import { createAuthClient } from 'better-auth/client';
import { twoFactorClient } from 'better-auth/client/plugins';

/**
 * Builds the Better Auth client: passkeys and TOTP, same origin as the page.
 *
 * @param origin - The origin of the page, which also serves `/api/auth`.
 * @returns The client.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- the type comes from the plugins, so it is inferred
function buildAuthClient(origin: string) {
	return createAuthClient({
		baseURL: origin,
		plugins: [passkeyClient(), twoFactorClient()],
	});
}

export type AuthClient = ReturnType<typeof buildAuthClient>;

/** The Better Auth client. `AuthActions` is the only code that uses it. */
export const AUTH_CLIENT = new InjectionToken<AuthClient>('AUTH_CLIENT', {
	factory: () => buildAuthClient(inject(DOCUMENT).location.origin),
	providedIn: 'root',
});
