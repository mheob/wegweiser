/** The zero people write after a country code; it is not dialed from abroad. */
const TRUNK_ZERO = /\(\s*0\s*\)/gu;
const COUNTRY_CODE = /^(?:\+|00)/u;

/**
 * @param text - A phone number as typed.
 * @returns Its digits, with a plus only where one leads.
 */
function digitsOf(text: string): string {
	const kept = text.replaceAll(/[^+\d]/gu, '');
	return `${kept.startsWith('+') ? '+' : ''}${kept.replaceAll('+', '')}`;
}

/**
 * The link that dials a phone number as people type it. `(0)` is dropped after a country code only:
 * without one, the zero belongs to the number.
 *
 * @param phone - The number, for example `+49 (0) 2631 / 123-45`.
 * @returns The link, for example `tel:+49263112345`; null without a digit.
 */
export function phoneHref(phone: string): string | null {
	const all = digitsOf(phone);
	const number = COUNTRY_CODE.test(all) ? digitsOf(phone.replaceAll(TRUNK_ZERO, '')) : all;
	return /\d/u.test(number) ? `tel:${number}` : null;
}
