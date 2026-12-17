import type { AuthErrorCode } from '#/auth/auth-actions';

const TEXTS: Readonly<Record<AuthErrorCode, string>> = {
	cancelled: 'Das hat nicht geklappt oder wurde abgebrochen. Bitte noch einmal versuchen.',
	invalid_code: 'Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.',
	invalid_credentials: 'Das Passwort stimmt nicht.',
	invitation_invalid: 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	last_sign_in_method: 'Das ist der letzte Zugang. Bitte zuerst einen anderen einrichten.',
	password_exists: 'Es ist schon ein Passwort gespeichert.',
	rate_limited: 'Zu viele Versuche. Bitte in einer Minute noch einmal versuchen.',
	session_not_fresh: 'Bitte zur Sicherheit erst ab- und wieder anmelden.',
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
