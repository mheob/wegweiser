/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */

/** What a spec needs of a `DataTransfer`, which jsdom does not have. */
class FakeTransfer {
	private readonly data = new Map<string, string>();
	public dropEffect = 'none';
	public effectAllowed = 'all';

	public get types(): string[] {
		return [...this.data.keys()];
	}

	public setData(type: string, value: string): void {
		this.data.set(type, value);
	}

	public getData(type: string): string {
		return this.data.get(type) ?? '';
	}

	public clearData(): void {
		this.data.clear();
	}

	public readonly setDragImage = (): void => undefined;
}

interface DragOptions {
	readonly transfer: FakeTransfer;
	readonly clientY?: number;
	readonly relatedTarget?: EventTarget | null;
}

/**
 * @param target - Where it happens.
 * @param type - `dragstart`, `dragover`, `dragleave`, `drop` or `dragend`.
 * @param options - What is dragged and where the pointer is.
 * @param options.transfer - What is dragged.
 * @returns The dispatched event.
 */
function drag(target: Node, type: string, { transfer, ...pointer }: DragOptions): Event {
	const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...pointer });
	Object.defineProperty(event, 'dataTransfer', { value: transfer });
	target.dispatchEvent(event);
	return event;
}

/**
 * Gives an element a place on the page, which jsdom does not compute.
 *
 * @param element - The element.
 * @param top - Its upper edge.
 * @param height - Its height.
 */
function place(element: Element, top: number, height: number): void {
	Object.defineProperty(element, 'getBoundingClientRect', {
		configurable: true,
		value: () => ({ bottom: top + height, height, left: 0, top }),
	});
}

export { drag, FakeTransfer, place };
