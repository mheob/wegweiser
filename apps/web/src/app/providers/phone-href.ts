/** The zero people write after a country code; it is not dialed from abroad. */
const TRUNK_ZERO = /\(\s*0\s*\)/gu;
const COUNTRY_CODE = /^(?:\+|00)/u;
/** From the first digit, or the plus before it, to the last digit. */
const NUMBER = /\+?[\s(]*\d(?:.*\d)?/su;
/** What one number consists of. */
const ONE_NUMBER = /^\+?[\d\s().\-‑–]*$/u;
/** An area code, with a country code or with its zero. */
const AREA_CODE = /^(?:(?:\+|00)\s*\d{1,3}[\s-]*|0\s*)\d{1,5}$/u;
/** The longest number there is (E.164), with its country code and without the `00` before it. */
const MAX_DIGITS = 15;

/**
 * @param text - A phone number as typed.
 * @returns Its digits, with a plus only where one leads.
 */
function digitsOf(text: string): string {
	const kept = text.replaceAll(/[^+\d]/gu, '');
	return `${kept.startsWith('+') ? '+' : ''}${kept.replaceAll('+', '')}`;
}

/**
 * @param text - What stands from the first digit to the last.
 * @returns Whether it is one number, by the rule of `phoneHref`.
 */
function isOneNumber(text: string): boolean {
	const [start = '', ...rest] = text.split('/');
	if (rest.length > 1 || !ONE_NUMBER.test(text.replace('/', ''))) return false;
	return rest.length === 0 || AREA_CODE.test(start.replaceAll(/[()]/gu, ' ').trim());
}

/**
 * The link that dials a phone number as people type it. `(0)` is dropped after a country code only:
 * without one, the zero belongs to the number.
 *
 * No link is better than a wrong one, so the text must hold one number only. Between its first and
 * its last digit there may be spaces, brackets, dots and hyphens, and one slash directly after the
 * area code (`02631/12345`). Anything else there, such as a word, a comma or a slash further on, may
 * start a second number. More than 15 digits are no phone number either.
 *
 * @param phone - The number, for example `+49 (0) 2631 / 123-45`.
 * @returns The link, for example `tel:+49263112345`; null without exactly one number.
 */
export function phoneHref(phone: string): string | null {
	const abroad = COUNTRY_CODE.test(digitsOf(phone));
	const [text] = NUMBER.exec(abroad ? phone.replaceAll(TRUNK_ZERO, ' ') : phone) ?? [];
	if (text === undefined || !isOneNumber(text)) return null;
	const number = digitsOf(text);
	const { length } = number.replace(COUNTRY_CODE, '');
	return length > MAX_DIGITS ? null : `tel:${number}`;
}
