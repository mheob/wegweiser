import { afterNextRender, ElementRef, inject, Injector } from '@angular/core';

/** Moves the focus within one component. */
interface FocusHelp {
	/** Gives the focus to the first of these ids that is in the component; says whether one is. */
	readonly first: (ids: readonly string[]) => boolean;
	/** Calls back once the page shows what has changed by now. */
	readonly afterRender: (act: () => void) => void;
	/**
	 * As `afterRender`, but only if nothing has the focus then, because its control was taken away. Ask
	 * before the page shows the change.
	 */
	readonly whenLost: (act: () => void) => void;
}

/**
 * Call it in an injection context of the component.
 *
 * @returns The help for its controls.
 */
function focusHelp(): FocusHelp {
	const host = inject<ElementRef<HTMLElement>>(ElementRef);
	const injector = inject(Injector);
	const afterRender = (act: () => void): void => {
		afterNextRender(act, { injector });
	};
	return {
		afterRender,
		first: (ids) => {
			const control = ids
				.filter((id) => id !== '')
				.map((id) => host.nativeElement.querySelector<HTMLElement>(`#${id}`))
				.find((element) => element !== null);
			control?.focus();
			return control !== undefined;
		},
		whenLost: (act) => {
			afterRender(() => {
				if (document.activeElement === document.body) act();
			});
		},
	};
}

export { focusHelp };
