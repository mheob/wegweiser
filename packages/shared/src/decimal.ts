import { decimalSchema, MAX_CENTS, MAX_DECIMALS } from '#/fields';
import { intlTag } from '#/i18n/format';
import type { Locale } from '#/i18n/locales';

const CENT_PLACES = 2;
const CENTS_PER_EURO = 100;
/** Large enough that every language groups it; Spanish leaves four digits together. */
const GROUPED_SAMPLE = 12_345.6;

/**
 * @param locale - A language of the app.
 * @returns The characters it writes between groups of three digits and before the decimals.
 */
function separators(locale: Locale): { readonly group: string; readonly decimal: string } {
	const parts = new Intl.NumberFormat(intlTag(locale)).formatToParts(GROUPED_SAMPLE);
	const textOf = (type: Intl.NumberFormatPartTypes): string =>
		parts
			.filter((part) => part.type === type)
			.map((part) => part.value)
			.join('');
	return { decimal: textOf('decimal'), group: textOf('group') };
}

/**
 * Reads a number of any size, see `parseDecimal`.
 *
 * @param text - The typed text.
 * @param locale - The language it is typed in.
 * @param places - The most decimals.
 * @returns The number, or null when the text does not fit the rules.
 */
function readDecimal(text: string, locale: Locale, places: number): string | null {
	const { decimal, group } = separators(locale);
	const plain = text
		.trim()
		.replaceAll(/[\u00A0\u202F]/gu, ' ')
		.replace('\u2212', '-');
	// A grouped number has the same separator throughout and does not start with 0.
	const pattern = new RegExp(
		String.raw`^(-?)(\d+|[1-9]\d{0,2}([ ${group}])\d{3}(?:\3\d{3})*)(?:[${decimal}](\d+))?$`,
		'u',
	);
	const [, sign = '', whole = '', , decimals = ''] = pattern.exec(plain) ?? [];
	if (whole === '' || decimals.length > places) return null;
	const digits = whole.replaceAll(/\D/gu, '').replace(/^0+(?=\d)/u, '');
	const fraction = decimals.replace(/0+$/u, '');
	const size = fraction === '' ? digits : `${digits}.${fraction}`;
	return size === '0' ? size : sign + size;
}

/**
 * Reads a number as people type it, by the rules of the given language. A text that does not fit them
 * is refused, such as `12.5` or `0.123` in German.
 *
 * @param text - The typed text. Groups of three digits may be separated as the language does it or by
 *   spaces; the minus may be the typographic one.
 * @param locale - The language it is typed in.
 * @param places - The most decimals, typed zeros included.
 * @returns The number in the form of `decimalSchema`, or null when the text does not fit the rules
 *   or the number does not fit into a field.
 */
function parseDecimal(text: string, locale: Locale, places: number): string | null {
	const value = readDecimal(text, locale, places);
	return decimalSchema.safeParse(value).success ? value : null;
}

/**
 * @param value - A number in the form of `decimalSchema`.
 * @param locale - The language to write it in.
 * @returns The number with all its decimals: `1.234,5` in German, `1,234.5` in English.
 */
function formatDecimal(value: string, locale: Locale): string {
	const { decimal, group } = separators(locale);
	// By hand: older browsers turn a text into a floating-point number before they format it.
	const [whole = '', ...decimals] = value.split('.');
	return [whole.replaceAll(/\B(?=(?:\d{3})+$)/gu, group), ...decimals].join(decimal);
}

/**
 * @param value - A number in the form of `decimalSchema`.
 * @returns It in units of its last possible decimal: up to 18 digits, too many for a `number`.
 */
function scaled(value: string): bigint {
	const [whole = '', decimals = ''] = value.split('.');
	return BigInt(whole + decimals.padEnd(MAX_DECIMALS, '0'));
}

/**
 * Compares two numbers exactly, to sort by them.
 *
 * @param a - A number in the form of `decimalSchema`.
 * @param b - Another one.
 * @returns Less than 0 when `a` is smaller, more than 0 when it is larger, 0 when they are equal.
 */
function compareDecimals(a: string, b: string): number {
	const first = scaled(a);
	const second = scaled(b);
	return Number(first > second) - Number(first < second);
}

/**
 * @param text - An amount in euros as people type it.
 * @returns The number without its `€`. At most one: a second one is left for the reader to refuse.
 */
function withoutEuro(text: string): string {
	const typed = text.trim();
	const withoutLeading = typed.replace(/^(?<minus>[-\u2212]?)€\s*/u, '$<minus>');
	return withoutLeading === typed ? typed.replace(/€$/u, '') : withoutLeading;
}

/**
 * Reads an amount in euros as people type it, with or without a `€` before or after it.
 *
 * @param text - The typed text.
 * @param locale - The language it is typed in.
 * @returns The amount in cents, or null when the text does not fit the rules of the language
 *   or the amount does not fit into a field.
 */
function parseCents(text: string, locale: Locale): number | null {
	const value = parseDecimal(withoutEuro(text), locale, CENT_PLACES);
	if (value === null) return null;
	const [euros = '', decimals = ''] = value.split('.');
	// Joined as text: 1.15 * 100 is 114.99999999999999.
	const cents = Number(euros + decimals.padEnd(CENT_PLACES, '0'));
	return Math.abs(cents) > MAX_CENTS ? null : cents;
}

/**
 * @param type - What is typed.
 * @param text - The typed text.
 * @param locale - The language it is typed in.
 * @returns Whether it fits the rules of the language and is refused only for its size.
 */
function isTooLarge(type: 'amount' | 'number', text: string, locale: Locale): boolean {
	return type === 'amount'
		? readDecimal(withoutEuro(text), locale, CENT_PLACES) !== null &&
				parseCents(text, locale) === null
		: readDecimal(text, locale, MAX_DECIMALS) !== null &&
				parseDecimal(text, locale, MAX_DECIMALS) === null;
}

/**
 * @param cents - An amount in cents.
 * @param locale - The language to write it in.
 * @returns The amount in euros: `1.234,56 €` in German (with a no-break space), `€1,234.56` in
 *   English.
 */
function formatCents(cents: number, locale: Locale): string {
	const format = new Intl.NumberFormat(intlTag(locale), { currency: 'EUR', style: 'currency' });
	// Exact: at this size a floating-point number holds more digits than the two decimals shown.
	return format.format(cents / CENTS_PER_EURO);
}

export { compareDecimals, formatCents, formatDecimal, isTooLarge, parseCents, parseDecimal };
