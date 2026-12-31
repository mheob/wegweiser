import { afterNextRender, afterRenderEffect, ElementRef, inject, Injector } from '@angular/core';

/**
 * Catches the focus of a page whose controls can go away with its data, as after a lost permission.
 * A focus that is somewhere stays there; a lost one goes to the alert that says why, or without one
 * to the heading, which needs a `tabindex`. What could not be saved of a task has an alert too, but
 * that one does not say why. Call it in an injection context of the component.
 *
 * @param gone - Whether the controls went away and the page says why. It reads signals, and each of
 * their changes checks the focus again.
 * @returns A function to call when a dialog of the page closed: it takes the id of the control that
 * opened it, for when that was drawn anew in the meantime.
 */
function catchLostFocus(gone: () => boolean): (opener: string) => void {
	const host = inject<ElementRef<HTMLElement>>(ElementRef);
	const injector = inject(Injector);
	const recover = (opener?: string): void => {
		if (document.activeElement !== document.body) return;
		const page = host.nativeElement;
		const control = opener === undefined ? null : page.querySelector<HTMLElement>(`#${opener}`);
		const alert = [...page.querySelectorAll<HTMLElement>('[role="alert"]')].find(
			(element) => element.closest('app-lost-saves') === null,
		);
		(alert ?? control ?? page.querySelector<HTMLElement>('h1'))?.focus();
	};
	afterRenderEffect(() => {
		if (gone()) recover();
	});
	return (opener) => {
		afterNextRender(
			() => {
				recover(opener);
			},
			{ injector },
		);
	};
}

export { catchLostFocus };
