/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { guardFileDrops } from '#/shell/file-drop-guard';

/**
 * @param type - `dragover` or `drop`.
 * @param types - What is dragged.
 * @returns The event; the test DOM has no `DragEvent` with data.
 */
function dragged(type: string, types: readonly string[]): Event {
	const event = new Event(type, { bubbles: true, cancelable: true });
	Object.defineProperty(event, 'dataTransfer', { value: { dropEffect: 'copy', types } });
	return event;
}

describe(guardFileDrops, () => {
	let stop: () => void;

	beforeEach(() => {
		stop = guardFileDrops(globalThis);
	});

	afterEach(() => {
		stop();
	});

	it.each(['dragover', 'drop'])('keeps the browser from opening a file on %s', (type) => {
		const event = dragged(type, ['Files']);
		document.body.dispatchEvent(event);

		expect(event.defaultPrevented).toBe(true);
		expect(event).toMatchObject({ dataTransfer: { dropEffect: 'none' } });
	});

	it.each(['dragover', 'drop'])('leaves a drag without files alone on %s', (type) => {
		const event = dragged(type, ['text/plain']);
		document.body.dispatchEvent(event);

		expect(event.defaultPrevented).toBe(false);
	});

	it('leaves what a drop zone took alone', () => {
		const event = dragged('dragover', ['Files']);
		document.body.addEventListener(
			'dragover',
			(taken) => {
				taken.preventDefault();
			},
			{ once: true },
		);
		document.body.dispatchEvent(event);

		expect(event).toMatchObject({ dataTransfer: { dropEffect: 'copy' } });
	});

	it('ends', () => {
		stop();
		const event = dragged('drop', ['Files']);
		document.body.dispatchEvent(event);

		expect(event.defaultPrevented).toBe(false);
	});
});
