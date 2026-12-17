import { setTimeout as delay } from 'node:timers/promises';

import { Secret, TOTP, URI } from 'otpauth';

const DIGITS = 6;
const MS_PER_SECOND = 1000;
const PERIOD_SECONDS = 30;
const PERIOD_MS = PERIOD_SECONDS * MS_PER_SECOND;
/** A code typed in the last seconds of its period could reach the server after the period ended. */
const MARGIN_MS = 3000;

/**
 * The current code of an authenticator app, as the app would show it: SHA-1, six digits, 30 seconds.
 *
 * @param secret - The shared secret in Base32, without spaces.
 * @returns The six-digit code.
 */
function totpCode(secret: string): string {
	const totp = new TOTP({
		algorithm: 'SHA1',
		digits: DIGITS,
		period: PERIOD_SECONDS,
		secret: Secret.fromBase32(secret),
	});
	return totp.generate();
}

/**
 * The current code, taken early enough in its period that it is still valid when the server checks
 * it.
 *
 * @param secret - The shared secret in Base32, without spaces.
 * @returns The six-digit code.
 */
async function freshTotpCode(secret: string): Promise<string> {
	const left = PERIOD_MS - (Date.now() % PERIOD_MS);
	if (left < MARGIN_MS) await delay(left);
	return totpCode(secret);
}

/**
 * Reads the secret from the `otpauth://` URI that the server answers when an app is added.
 *
 * @param uri - The URI.
 * @returns The secret in Base32.
 * @throws {TypeError} When the URI is not a TOTP URI.
 */
function totpSecretOf(uri: string): string {
	const otp = URI.parse(uri);
	if (!(otp instanceof TOTP)) throw new TypeError('The server answered no TOTP URI');
	return otp.secret.base32;
}

export { freshTotpCode, totpCode, totpSecretOf };
