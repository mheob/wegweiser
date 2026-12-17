import type { AuthErrorCode } from '#/auth/auth-actions';

const TEXTS: Readonly<Record<AuthErrorCode, string>> = {
	// This and `sign_in_expired` and `too_many_codes` come only from the code step of the sign-in page:
	// these pages confirm a code inside a session, which Better Auth neither locks nor lets expire.
	account_locked: 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	cancelled: 'Das hat nicht geklappt oder wurde abgebrochen. Bitte noch einmal versuchen.',
	invalid_code: 'Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.',
	invalid_credentials: 'Das Passwort stimmt nicht.',
	invitation_invalid: 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	last_sign_in_method: 'Das ist der letzte Zugang. Bitte zuerst einen anderen einrichten.',
	password_exists: 'Es ist schon ein Passwort gespeichert.',
	rate_limited: 'Zu viele Versuche. Bitte in einer Minute noch einmal versuchen.',
	session_not_fresh: 'Bitte zur Sicherheit erst ab- und wieder anmelden.',
	sign_in_expired: 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	too_many_codes: 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	unknown: 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
};

/**
 * The text on the setup and the security page after a failed return from linking a Google or Microsoft
 * account (`?fehler=sso`). The server logs the reason; the most likely one for the person is named.
 */
export const LINK_FAILED_TEXT =
	'Das Konto ließ sich nicht verknüpfen. Vielleicht ist es schon mit einem anderen Zugang verknüpft.';

/**
 * The text for a failed call of the setup and the security pages. The texts avoid the address, so one
 * text serves "du" and "Sie".
 *
 * @param code - The code of the failed call.
 * @returns The text.
 */
export function problemText(code: AuthErrorCode): string {
	return TEXTS[code];
}

/**
 * The text for a failed call during the setup. A first way in needs a session younger than a day, and
 * the setup page offers no sign-in: a person without a password needs a new link. A person with a
 * password finishes with password and app, which needs no fresh session; a reset would delete the
 * password.
 *
 * @param code - The code of the failed call.
 * @param hasPassword - Whether the person already has a password.
 * @returns The text.
 */
export function setupProblemText(code: AuthErrorCode, hasPassword: boolean): string {
	if (code !== 'session_not_fresh') return problemText(code);
	return hasPassword
		? 'Bitte die Einrichtung mit Passwort und Authenticator-App abschließen.'
		: 'Die Einrichtung über diesen Link ist abgelaufen. Bitte beim Admin einen neuen Einladungslink anfordern.';
}
