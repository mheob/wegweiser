/** A number as it is stored: the international notation of E.123 (`toE123`). */
const STORED = /^\+\d+(?: \d+)*$/u;

/**
 * The link that dials a stored phone number. A number saved before the one notation, which has no
 * international form, gets no link: no link is better than a wrong one.
 *
 * @param phone - The number, for example `+49 2631 12345`.
 * @returns The link, for example `tel:+49263112345`; null for any other text.
 */
export function phoneHref(phone: string): string | null {
	return STORED.test(phone) ? `tel:${phone.replaceAll(' ', '')}` : null;
}
