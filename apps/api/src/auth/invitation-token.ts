import { createHash, randomBytes } from 'node:crypto';

// 32 bytes are 43 characters in base64url, the format `acceptInvitationRequestSchema` accepts.
const TOKEN_BYTES = 32;

/** How long an invitation link stays valid. */
export const INVITATION_VALIDITY_DAYS = 7;

/** A new invitation token and the hash that is stored in its place. */
export interface InvitationToken {
	/** Goes only into the link, never into the database or a log. */
	readonly token: string;
	readonly tokenHash: string;
}

/**
 * The value stored for a token: the database never holds the token itself.
 *
 * @param token - The token from the link.
 * @returns Its SHA-256 as hex.
 */
export function hashInvitationToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

/**
 * Creates the token of a new invitation link.
 *
 * @returns 32 random bytes as base64url (43 characters), and their hash.
 */
export function createInvitationToken(): InvitationToken {
	const token = randomBytes(TOKEN_BYTES).toString('base64url');
	return { token, tokenHash: hashInvitationToken(token) };
}

/**
 * The link of an invitation. The token sits in the fragment, so the browser never sends it to a
 * server: it reaches no server log and no `Referer` header. The invitation page reads it and sends it
 * with a POST after a click, so a mail scanner that opens the link uses nothing up.
 *
 * @param appOrigin - The app's origin, for example `https://beirat.weg-ths.de`.
 * @param token - The token.
 * @returns `<appOrigin>/einladung#<token>`.
 */
export function invitationLink(appOrigin: string, token: string): string {
	return `${appOrigin}/einladung#${token}`;
}
