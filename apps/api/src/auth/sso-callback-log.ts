import { SSO_PROVIDERS, type SsoProvider } from '@wegweiser/shared';
import type { BetterAuthPlugin } from 'better-auth';
import { createAuthMiddleware } from 'better-auth/api';

import { logSsoFailure } from '#/auth/auth-logger';

// Better Auth's route of the return from a provider, as the hooks see it.
const CALLBACK = '/callback/:id';

/**
 * @param id - The provider segment of the callback path, as the browser sent it.
 * @returns The provider, if it is one of the app's.
 */
function providerOf(id: unknown): SsoProvider | undefined {
	return SSO_PROVIDERS.find((provider) => provider === id);
}

/**
 * @param location - Where the callback redirects to.
 * @param baseURL - The base of a relative location.
 * @returns The `error` of a redirect to an error page, otherwise `null`.
 */
function failureOf(location: string | null | undefined, baseURL: string): string | null {
	if (location === null || location === undefined || !URL.canParse(location, baseURL)) return null;
	return new URL(location, baseURL).searchParams.get('error');
}

/**
 * Logs every failed return from Google or Microsoft, as a Better Auth plugin (id `sso-callback-log`).
 * Better Auth answers each failure with a redirect to the error page of the flow, `?error=<code>`
 * appended; this after hook reads the code there (`logSsoFailure`). A successful return logs nothing.
 *
 * @returns The plugin.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type, typescript/explicit-module-boundary-types -- inferred, like Better Auth's own plugins
export function ssoCallbackLog() {
	return {
		hooks: {
			after: [
				{
					// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Better Auth's own argument type
					handler: createAuthMiddleware(async (ctx) => {
						await Promise.resolve();
						const code = failureOf(
							ctx.context.responseHeaders?.get('location'),
							ctx.context.baseURL,
						);
						if (code !== null) logSsoFailure(providerOf(ctx.params?.id), code);
					}),
					matcher: (context: { readonly path?: string }) => context.path === CALLBACK,
				},
			],
		},
		id: 'sso-callback-log',
	} satisfies BetterAuthPlugin;
}
