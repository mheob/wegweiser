/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */

/**
 * Refuses files that nothing on the page took: the browser would open them in place of the app.
 *
 * @param event - Something dragged over the page, or dropped on it.
 */
function refuseFiles(event: DragEvent): void {
	const transfer = event.dataTransfer;
	if (event.defaultPrevented || transfer?.types.includes('Files') !== true) return;
	event.preventDefault();
	transfer.dropEffect = 'none';
}

/**
 * @param view - The window. Its listeners come last, after those of a drop zone.
 * @returns Ends it.
 */
export function guardFileDrops(
	view: Pick<Window, 'addEventListener' | 'removeEventListener'>,
): () => void {
	view.addEventListener('dragover', refuseFiles);
	view.addEventListener('drop', refuseFiles);
	return () => {
		view.removeEventListener('dragover', refuseFiles);
		view.removeEventListener('drop', refuseFiles);
	};
}
