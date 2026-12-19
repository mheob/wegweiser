/** The index of the last word in a list. */
const LAST_WORD = -1;

/**
 * The words of a name, split at whitespace. A hyphen does not split a word.
 *
 * @param name - The full name as entered.
 * @returns The non-empty words, in order.
 */
function words(name: string): string[] {
	return name.split(/\s+/u).filter((word) => word !== '');
}

/**
 * The first letter of a word, upper-cased. The first code point is taken, so an astral letter stays whole.
 *
 * @param word - A non-empty word.
 * @returns The first letter, or `''` for an empty word.
 */
function letter(word: string): string {
	const code = word.codePointAt(0);
	return code === undefined ? '' : String.fromCodePoint(code).toLocaleUpperCase();
}

/**
 * The first name of a person: their first word, as the overview greets them.
 *
 * @param name - The full name as entered.
 * @returns For example `Erika` for `Erika Beispiel`; `''` for a blank name.
 */
export function firstName(name: string): string {
	return words(name).at(0) ?? '';
}

/**
 * The initials the user card shows: the first letter of the first word and of the last word, or only of
 * the first when the name has one word.
 *
 * @param name - The full name as entered.
 * @returns For example `EB` for `Erika Beispiel`, `C` for `Cher`; `''` for a blank name.
 */
export function initials(name: string): string {
	const list = words(name);
	const first = list.at(0);
	if (first === undefined) {
		return '';
	}
	// Without a second word `slice(1)` is empty, so `last` is `undefined` and one letter shows.
	const last = list.slice(1).at(LAST_WORD);
	return last === undefined ? letter(first) : `${letter(first)}${letter(last)}`;
}
