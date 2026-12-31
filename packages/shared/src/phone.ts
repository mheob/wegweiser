import { parsePhoneNumberFromString } from 'libphonenumber-js/min';

/** A number without a country code is a German one. */
const DEFAULT_COUNTRY = 'DE';
/** No German area code starts so: these are 110, 112, 115, 116117 and their like. */
const GERMAN_SHORT_NUMBER = '11';

/**
 * The international notation of ITU-T E.123, the one way a phone number is stored: a plus, the
 * country code and the number, with spaces as the only separators, for example `+49 30 1234567`.
 *
 * @param typed - A phone number as typed.
 * @returns It in that notation; null when the text is not one number with such a form, such as a
 *   short number, a number with an extension or a number with a word beside it.
 */
function toE123(typed: string): string | null {
	const number = parsePhoneNumberFromString(typed, {
		defaultCountry: DEFAULT_COUNTRY,
		extract: false,
	});
	if (number === undefined || !number.isPossible() || number.ext !== undefined) return null;
	const isShort =
		number.countryCallingCode === '49' && number.nationalNumber.startsWith(GERMAN_SHORT_NUMBER);
	// Some countries group with hyphens; E.123 does not.
	return isShort ? null : number.formatInternational().replaceAll(/[^+\d]+/gu, ' ');
}

export { toE123 };
