/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { found } from '#/tasks/testing/story-drag';

/**
 * @param cell - A cell with a number.
 * @param part - What to look for in its text.
 * @returns On how many lines that part is.
 */
function linesOf(cell: Element, part: RegExp): number {
	const text = found(
		[...cell.querySelectorAll('span')]
			.map(({ firstChild }) => firstChild)
			.find((node) => node instanceof Text && part.test(node.data)),
	);
	const match = found(part.exec(text.nodeValue ?? ''));
	const range = document.createRange();
	range.setStart(text, match.index);
	range.setEnd(text, match.index + match[0].length);
	return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
}

export { linesOf };
