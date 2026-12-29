/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output,
	signal,
	viewChild,
} from '@angular/core';
import type { Section } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/**
 * Asks before a section is deleted, and for one with tasks where they go. It opens as a modal dialog
 * when it is created and reports with `dismissed` when it was closed. The page closes it by removing
 * it after the deletion; a refusal comes back as `problem`, and the chosen section stays.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, ProblemAlertComponent, TPipe],
	selector: 'app-delete-section-dialog',
	styleUrl: './dialog.css',
	templateUrl: './delete-section-dialog.html',
})
export class DeleteSectionDialogComponent {
	public readonly busy = input(false);
	public readonly name = input.required<string>();
	public readonly problem = input<string | null>(null);
	public readonly targets = input.required<readonly Section[]>();
	public readonly tasks = input.required<number>();

	/** The section the tasks go to; `null` for a section without tasks. */
	public readonly confirmed = output<string | null>();
	public readonly dismissed = output();

	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
	private readonly field = viewChild<ElementRef<HTMLSelectElement>>('field');

	private readonly picked = signal('');
	/** The chosen section, as long as it still exists. */
	protected readonly chosen = computed(() =>
		this.targets().some(({ id }) => id === this.picked()) ? this.picked() : '',
	);
	protected readonly invalid = signal(false);

	public constructor() {
		afterNextRender(() => {
			const dialog = this.dialog().nativeElement;
			if (!dialog.open) dialog.showModal();
		});
	}

	protected pick(event: Event): void {
		if (event.target instanceof HTMLSelectElement) this.picked.set(event.target.value);
		this.invalid.set(false);
	}

	protected submit(event: Event): void {
		event.preventDefault();
		if (this.busy()) return;
		if (this.tasks() === 0) {
			this.confirmed.emit(null);
			return;
		}
		const target = this.chosen();
		this.invalid.set(target === '');
		if (target === '') this.field()?.nativeElement.focus();
		else this.confirmed.emit(target);
	}

	protected cancel(): void {
		if (!this.busy()) this.dialog().nativeElement.close();
	}

	/**
	 * Esc must not close the dialog while the deletion runs: its answer would have nowhere to go.
	 *
	 * @param event - The `cancel` event of the dialog.
	 */
	protected keepOpenWhileBusy(event: Event): void {
		if (this.busy()) event.preventDefault();
	}
}
