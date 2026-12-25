import type { Locale } from '@wegweiser/shared';

const ESCAPES: Readonly<Record<string, string>> = {
	'"': '&quot;',
	'&': '&amp;',
	"'": '&#39;',
	'<': '&lt;',
	'>': '&gt;',
};

/**
 * The HTML twin of a plain-text mail, which Scaleway asks for: the same text, escaped, without
 * styles, images or links.
 *
 * @param text - The text, its blocks separated by blank lines.
 * @param locale - The language of the text.
 * @returns The HTML document.
 */
export function textToHtml(text: string, locale: Locale): string {
	const escaped = text.replaceAll(/["&'<>]/gu, (character) => ESCAPES[character]);
	const blocks = escaped
		.split(/\n{2,}/u)
		.map((block) => `<p>${block.replaceAll('\n', '<br>')}</p>`);
	return `<!DOCTYPE html><html lang="${locale}"><body>${blocks.join('')}</body></html>`;
}
