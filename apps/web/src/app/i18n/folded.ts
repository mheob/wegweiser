/**
 * @param text - A text.
 * @param tag - The BCP 47 tag of the language.
 * @returns The text without differences in case or in the Unicode form of an umlaut. The upper case
 *   last, because it also makes `ß` and `SS` the same.
 */
function folded(text: string, tag: string): string {
	return text.normalize('NFC').toLocaleLowerCase(tag).toLocaleUpperCase(tag);
}

export { folded };
