interface Icon {
	name: string;
	svg: string;
}

const ROOT_SVG = /<svg\b(?<attributes>[^>]*)>(?<inner>[\s\S]*?)<\/svg>/u;
const VIEW_BOX = /\bviewBox="(?<viewBox>[^"]*)"/u;
// The root attributes the symbol replaces: the namespace, the size and the viewBox. Exactly one
// whitespace character in front keeps `stroke-width` from matching `width` and keeps the match
// linear: a `\s*` there would scan every run of whitespace again from each of its characters.
const SYMBOL_ATTRIBUTES = /\s(?:xmlns|width|height|viewBox)="[^"]*"/gu;
const WHITESPACE = /\s+/gu;
const FIXED_COLOR = /(?<![\w-])(?<property>fill|stroke)="#[0-9a-fA-F]{3,8}"/gu;

function toSymbol({ name, svg }: Readonly<Icon>): string {
	const { attributes = '', inner = '' } = ROOT_SVG.exec(svg)?.groups ?? {};
	const viewBox = VIEW_BOX.exec(attributes)?.groups?.viewBox;
	if (viewBox === undefined) {
		throw new Error(`Icon ${name} has no viewBox`);
	}

	// The design icons carry their stroke styling on the root element, which a symbol drops. Keep it on
	// a group, and map the fixed color to `currentColor` so the icon follows the text color.
	const styling = attributes
		.replaceAll(SYMBOL_ATTRIBUTES, '')
		.replaceAll(WHITESPACE, ' ')
		.replaceAll(FIXED_COLOR, '$<property>="currentColor"')
		.trim();
	const markup = inner.replaceAll(FIXED_COLOR, '$<property>="currentColor"').trim();
	const content = styling === '' ? markup : `<g ${styling}>${markup}</g>`;

	return `<symbol id="${name}" viewBox="${viewBox}">${content}</symbol>`;
}

// Builds one SVG sprite with a `<symbol>` per icon, sorted by name, for `<use href="icons.svg#name">`.
export function buildSprite(icons: readonly Readonly<Icon>[]): string {
	const symbols = icons
		.toSorted((a, b) => a.name.localeCompare(b.name, 'en'))
		.map((icon) => toSymbol(icon));

	return `<svg xmlns="http://www.w3.org/2000/svg">\n${symbols.join('\n')}\n</svg>\n`;
}
