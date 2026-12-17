import { Secret, TOTP, URI } from 'otpauth';

/**
 * The current code of an authenticator app, as the app would show it.
 *
 * @param secret - The app's secret in Base32, as `createUser` returns it.
 * @returns The six-digit code of the current 30-second period.
 */
export function totpCode(secret: string): string {
	return TOTP.generate({ secret: Secret.fromBase32(secret) });
}

/**
 * Reads the secret from the `otpauth://` URI that Better Auth answers when an app is added.
 *
 * @param uri - The `totpURI`.
 * @returns The secret in Base32.
 * @throws {TypeError} When the URI is not a TOTP URI.
 */
export function totpSecretOf(uri: string): string {
	const otp = URI.parse(uri);
	if (!(otp instanceof TOTP)) throw new TypeError('Better Auth answered no TOTP URI');
	return otp.secret.base32;
}

/**
 * The current code of a person's authenticator app.
 *
 * @param user - The person, as `createUser` returns them.
 * @param user.totpSecret - The app's secret, set with the method `totp`.
 * @returns The six-digit code of the current 30-second period.
 * @throws {TypeError} When the person has no app.
 */
export function currentCode({ totpSecret }: { readonly totpSecret?: string }): string {
	if (totpSecret === undefined) throw new TypeError('The person has no authenticator app');
	return totpCode(totpSecret);
}

/**
 * A code that the person's authenticator app does not show now.
 *
 * @param user - The person, as `createUser` returns them.
 * @param user.totpSecret - The app's secret, set with the method `totp`.
 * @returns A six-digit code half a million away from the current one.
 */
export function wrongCode(user: { readonly totpSecret?: string }): string {
	const HALF = 500_000;
	const ALL = 1_000_000;
	return String((Number(currentCode(user)) + HALF) % ALL).padStart(6, '0');
}
