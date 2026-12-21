/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */

/**
 * @param element - An element.
 * @returns Whether the person can see it: no `display: none` on it or any parent, and no
 *   `visibility: hidden`. (The sidebar and the tab bar of the app frame share their anchors; the
 *   one the screen width hides is not visible.)
 */
function isVisible(element: HTMLElement): boolean {
	const view = element.ownerDocument.defaultView;
	if (view === null) return false;
	for (let node: Element | null = element; node !== null; node = node.parentElement) {
		if (view.getComputedStyle(node).display === 'none') return false;
	}
	return view.getComputedStyle(element).visibility !== 'hidden';
}

/**
 * @param anchor - The name of an element a tour step points at (`data-tour`).
 * @param root - Where to look.
 * @returns The first element of that name the person can see, or `null`.
 */
export function findAnchor(anchor: string, root: ParentNode = document): HTMLElement | null {
	const candidates = root.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(anchor)}"]`);
	return [...candidates].find((element) => isVisible(element)) ?? null;
}
