/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { expect, waitFor } from 'storybook/test';

/**
 * What a browser fires for a drag, with the pointer just inside the upper edge of the target.
 *
 * @param target - Where it happens.
 * @param type - The kind of drag event.
 * @param dataTransfer - What is dragged.
 */
function fireDrag(target: Element, type: string, dataTransfer: DataTransfer): void {
	const clientY = target.getBoundingClientRect().top + 1;
	target.dispatchEvent(
		new DragEvent(type, { bubbles: true, cancelable: true, clientY, dataTransfer }),
	);
}

/**
 * @param element - An element the example has.
 * @returns It.
 */
function found<T>(element: T | null | undefined): T {
	if (element === null || element === undefined) throw new Error('The example has changed.');
	return element;
}

/**
 * Drags a grip onto the upper edge of a row or card and drops it there, checking what shows on the way.
 *
 * @param grip - The grip of the dragged task.
 * @param row - The row or card it goes before.
 * @param section - The section of that row.
 */
async function dragOnto(grip: Element, row: Element, section: Element): Promise<void> {
	const transfer = new DataTransfer();
	fireDrag(grip, 'dragstart', transfer);
	fireDrag(row, 'dragover', transfer);
	await waitFor(async () => expect(section).toHaveAttribute('data-drop-over'));
	const line = found(section.querySelector('.drop-line'));
	await expect(line).toBeVisible();
	await expect(
		Math.abs(line.getBoundingClientRect().top - row.getBoundingClientRect().top),
	).toBeLessThan(8);

	fireDrag(row, 'drop', transfer);
	fireDrag(grip, 'dragend', transfer);
	await waitFor(async () => {
		await expect(line).not.toBeVisible();
		await expect(section).not.toHaveAttribute('data-drop-over');
	});
}

export { dragOnto, found };
