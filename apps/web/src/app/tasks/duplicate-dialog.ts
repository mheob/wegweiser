/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	input,
	output,
	viewChild,
} from '@angular/core';
import type { Section } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { TPipe } from '#/i18n/t-pipe';

/**
 * Asks in which section the copy of a task goes. It opens as a modal dialog when it is created and
 * reports with `dismissed` when it was closed. The panel closes it by removing it after a success; a
 * refusal comes back as `problem` and the dialog stays open.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ProblemAlertComponent, TPipe],
	selector: 'app-duplicate-dialog',
	styleUrl: '../projects/dialog.css',
	templateUrl: './duplicate-dialog.html',
})
export class DuplicateDialogComponent {
	public readonly busy = input(false);
	public readonly name = input.required<string>();
	public readonly problem = input<string | null>(null);
	/** The sections of the project; `null` while they load. */
	public readonly sections = input.required<readonly Section[] | null>();
	/** The section of the task, preselected. */
	public readonly selected = input.required<string | null>();

	/** The section the copy goes to. */
	public readonly submitted = output<string>();
	public readonly dismissed = output();

	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
	private readonly field = viewChild<ElementRef<HTMLSelectElement>>('field');

	public constructor() {
		afterNextRender(() => {
			const dialog = this.dialog().nativeElement;
			if (!dialog.open) dialog.showModal();
		});
	}

	protected submit(event: Event): void {
		event.preventDefault();
		const section = this.field()?.nativeElement.value;
		if (this.busy() || section === undefined) return;
		this.submitted.emit(section);
	}

	protected cancel(): void {
		if (!this.busy()) this.dialog().nativeElement.close();
	}

	/**
	 * Esc must not close the dialog while the copy is made: a refusal would have nowhere to go.
	 *
	 * @param event - The `cancel` event of the dialog.
	 */
	protected keepOpenWhileBusy(event: Event): void {
		if (this.busy()) event.preventDefault();
	}
}
