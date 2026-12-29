/** A piece of a text: an address to link, or plain text. */
interface TextPart {
	readonly text: string;
	readonly link: boolean;
}

const ADDRESS = /https:\/\/[^\s<>"]+/gu;
/** How much goes from the end at a time. */
const CHARACTER = 1;
/** Nothing but the scheme is no address. */
const SCHEME = 'https://';
/** Punctuation after an address belongs to the sentence. */
const TRAILING = /[!'),.:;?\]}]$/u;

function count(text: string, sign: string): number {
	return text.split(sign).length - 1;
}

/**
 * @param found - What looks like an address, with what follows it in the sentence.
 * @returns The address alone; a closing bracket stays when the address opened it.
 */
function withoutPunctuation(found: string): string {
	let address = found;
	while (TRAILING.test(address)) {
		if (address.endsWith(')') && count(address, '(') >= count(address, ')')) break;
		address = address.slice(0, -CHARACTER);
	}
	return address;
}

/**
 * @param text - Plain text as a person wrote it.
 * @returns Its pieces in order, with the `https://` addresses marked. Line breaks stay in the text.
 */
export function linkedText(text: string): TextPart[] {
	const parts: TextPart[] = [];
	let done = 0;
	for (const match of text.matchAll(ADDRESS)) {
		const address = withoutPunctuation(match[0]);
		if (address !== SCHEME) {
			if (match.index > done) parts.push({ link: false, text: text.slice(done, match.index) });
			parts.push({ link: true, text: address });
			done = match.index + address.length;
		}
	}
	if (done < text.length) parts.push({ link: false, text: text.slice(done) });
	return parts;
}

export type { TextPart };
