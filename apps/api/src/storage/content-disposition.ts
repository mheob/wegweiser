// What a quoted file name cannot hold: everything but printable ASCII, quotes and backslashes.
const NOT_QUOTABLE = /[^\u0020-\u007E]|["\\]/gu;
// What `encodeURIComponent` leaves as it is, although RFC 8187 does not allow it.
const NOT_ENCODED = /['()*]/gu;
const HEXADECIMAL = 16;

/**
 * @param character - One ASCII character.
 * @returns It percent-encoded.
 */
function percentEncoded(character: string): string {
	return `%${Number(character.codePointAt(0)).toString(HEXADECIMAL).toUpperCase()}`;
}

/**
 * The header of a download: the browser saves the file and never shows it in the app's origin.
 *
 * @param name - The file's name, without lone surrogates (`cleanFileName`).
 * @returns `attachment` with the name, plain for old clients and exact in `filename*`.
 */
export function contentDisposition(name: string): string {
	const plain = name.replaceAll(NOT_QUOTABLE, '_');
	const exact = encodeURIComponent(name).replaceAll(NOT_ENCODED, percentEncoded);
	return `attachment; filename="${plain}"; filename*=UTF-8''${exact}`;
}
