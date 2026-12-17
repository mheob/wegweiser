import type { ApiErrorCode } from '@wegweiser/shared';

const TEXTS: Readonly<Partial<Record<ApiErrorCode, string>>> = {
	email_taken: 'Für diese E-Mail-Adresse gibt es schon einen Zugang.',
	last_admin: 'Es muss mindestens einen Admin geben.',
	self_deactivation: 'Das eigene Konto kann nicht deaktiviert werden.',
};

const OTHER = 'Das hat nicht geklappt. Bitte noch einmal versuchen.';

/**
 * The text for a refused change on the people page. The texts avoid the address.
 *
 * @param code - The code of the refusal.
 * @returns The text; every code without its own gets the general one.
 */
export function peopleProblemText(code: ApiErrorCode): string {
	return TEXTS[code] ?? OTHER;
}
