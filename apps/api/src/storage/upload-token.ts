import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';

import { z } from 'zod';

const KEY_BYTES = 32;
// Separates this key from every other use of `AUTH_SECRET`.
const KEY_PURPOSE = 'wegweiser:upload-token';

/** What one upload address allows: these bytes, for this person, until then. */
export interface UploadClaim {
	readonly key: string;
	readonly size: number;
	readonly userId: string;
	readonly validUntil: Date;
}

const payloadSchema = z.tuple([z.string(), z.number().int(), z.string(), z.number().int()]);

function macOf(payload: string, authSecret: string): string {
	// oxlint-disable-next-line node/no-sync -- derives 32 bytes, too little work to wait for
	const key = Buffer.from(hkdfSync('sha256', authSecret, '', KEY_PURPOSE, KEY_BYTES));
	return createHmac('sha256', key).update(payload).digest('base64url');
}

/**
 * @param claim - What the token allows.
 * @param authSecret - The app's secret. Never logged.
 * @returns `<claim>.<keyed hash>`, both in base64url, so it fits in a path.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- holds a date
export function signUploadToken(claim: UploadClaim, authSecret: string): string {
	const { key, size, userId, validUntil } = claim;
	const payload = Buffer.from(JSON.stringify([key, size, userId, validUntil.getTime()])).toString(
		'base64url',
	);
	return `${payload}.${macOf(payload, authSecret)}`;
}

/**
 * @param token - A token as it was sent.
 * @param authSecret - The app's secret.
 * @param now - The time to check the expiry against.
 * @returns What the token allows, or null when it is altered, not ours or expired.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a date
export function readUploadToken(token: string, authSecret: string, now: Date): UploadClaim | null {
	const parts = token.split('.');
	if (parts.length !== 2) return null;
	const [payload, mac] = parts;
	// Compared as text: decoding base64url would accept more than one spelling of a hash.
	const expected = Buffer.from(macOf(payload, authSecret));
	const sent = Buffer.from(mac);
	if (sent.length !== expected.length || !timingSafeEqual(sent, expected)) return null;
	// Signed by us, so it is the JSON that `signUploadToken` wrote.
	const [key, size, userId, expiresAt] = payloadSchema.parse(
		JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
	);
	if (now.getTime() >= expiresAt) return null;
	return { key, size, userId, validUntil: new Date(expiresAt) };
}
