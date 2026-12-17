import { acceptInvitationRequestSchema } from '@wegweiser/shared';
import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint, formCsrfMiddleware, isAPIError } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';

import { hashInvitationToken } from '#/auth/invitation-token';
import type { InvitationsRepository } from '#/db/invitations-repository';

// One answer for every failure: an unknown, used, expired or revoked link, a deactivated person, a
// malformed token. A guess learns nothing from it.
const INVITATION_INVALID = { code: 'INVITATION_INVALID', message: 'Invalid invitation' };

/**
 * @returns The answer to every link that does not work.
 */
function invitationInvalid(): APIError {
	return APIError.from('BAD_REQUEST', INVITATION_INVALID);
}

/**
 * Accepting an invitation, as a Better Auth plugin (id `invitation`): `POST /invitation/accept` with
 * `{ token }` uses the link up, signs the person in with a new session and answers `{ ok: true }`.
 * The pattern of Better Auth's magic-link plugin, but only with a POST: the token comes from the
 * link's fragment after a click, so a mail scanner that opens the link uses nothing up (a GET finds
 * no route).
 *
 * @param invitations - The invitations repository.
 * @returns The plugin.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type, typescript/explicit-module-boundary-types -- inferred, so `auth.api` keeps the endpoint's types
export function invitationPlugin(invitations: InvitationsRepository) {
	return {
		endpoints: {
			acceptInvitation: createAuthEndpoint(
				'/invitation/accept',
				{
					body: acceptInvitationRequestSchema,
					method: 'POST',
					onValidationError: () => {
						throw invitationInvalid();
					},
					// Checks the `Origin` even without a cookie, as on the password sign-in: no other site
					// can sign a browser in with a link of its own.
					use: [formCsrfMiddleware],
				},
				// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Better Auth's own argument type
				async (ctx) => {
					const userId = await invitations.consume(hashInvitationToken(ctx.body.token), new Date());
					if (userId === null) throw invitationInvalid();
					const user = await ctx.context.internalAdapter.findUserById(userId);
					if (user === null) throw invitationInvalid();
					try {
						const session = await ctx.context.internalAdapter.createSession(userId);
						await setSessionCookie(ctx, { session, user });
					} catch (error) {
						// The session rule refuses a person deactivated since the link was used up.
						if (isAPIError(error)) throw invitationInvalid();
						throw error;
					}
					return ctx.json({ ok: true });
				},
			),
		},
		id: 'invitation',
	} satisfies BetterAuthPlugin;
}
