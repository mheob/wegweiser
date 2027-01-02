/* oxlint-disable typescript/prefer-readonly-parameter-types -- a signal is mutable */
import { computed, type Signal, signal } from '@angular/core';

/**
 * A form over something stored that others can change while it is open: it holds only what the
 * person changed. Every other field follows what is stored, so a save never puts an old value over
 * the change of someone else.
 */
class TypedDraft<T extends object> {
	private readonly edits = signal<Partial<T>>({});

	/** What the form shows. */
	public readonly value: Signal<T>;
	/** Whether closing the form would lose something. */
	public readonly changed = computed(() => Object.keys(this.edits()).length > 0);

	/** @param stored - The fields as they are stored now. */
	public constructor(private readonly stored: Signal<T>) {
		this.value = computed(() => ({ ...stored(), ...this.edits() }));
	}

	/**
	 * @param field - A field.
	 * @param value - What the person put there; the stored value is no change of theirs.
	 */
	public set<K extends keyof T>(field: K, value: T[K]): void {
		this.edits.update((edits) => {
			if (value !== this.stored()[field]) return { ...edits, [field]: value };
			const others = Object.entries(edits).filter(([name]) => name !== field);
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the same fields, one fewer
			return Object.fromEntries(others) as Partial<T>;
		});
	}
}

export { TypedDraft };
