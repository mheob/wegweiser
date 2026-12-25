/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	inject,
	Injector,
	input,
	output,
	signal,
	viewChild,
} from '@angular/core';
import { anonymizeRequestSchema } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/**
 * Asks for the reason before a person's data is deleted for good. It opens as a modal dialog when it
 * is created and reports with `dismissed` when it was closed. The page closes it by removing it after
 * the deletion; a refusal comes back as `problem` and the dialog stays open.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, ProblemAlertComponent, TPipe],
	selector: 'app-anonymize-dialog',
	styleUrl: './person-dialog.css',
	templateUrl: './anonymize-dialog.html',
})
export class AnonymizeDialogComponent {
	public readonly busy = input(false);
	public readonly name = input.required<string>();
	public readonly problem = input<string | null>(null);

	/** The trimmed reason. */
	public readonly confirmed = output<string>();
	public readonly dismissed = output();

	private readonly injector = inject(Injector);
	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
	private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

	protected readonly invalid = signal(false);

	public constructor() {
		afterNextRender(() => {
			const dialog = this.dialog().nativeElement;
			if (!dialog.open) dialog.showModal();
		});
	}

	protected submit(event: Event): void {
		event.preventDefault();
		if (this.busy()) return;
		const field = this.field().nativeElement;
		const parsed = anonymizeRequestSchema.safeParse({ reason: field.value });
		this.invalid.set(!parsed.success);
		if (parsed.success) {
			this.confirmed.emit(parsed.data.reason);
			return;
		}
		afterNextRender(
			() => {
				field.focus();
			},
			{ injector: this.injector },
		);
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
