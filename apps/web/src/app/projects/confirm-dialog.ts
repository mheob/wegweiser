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

import { TPipe } from '#/i18n/t-pipe';

/**
 * Asks before something hides content. It opens as a modal dialog when it is created. It closes
 * itself on either button, so the focus returns to where it came from, and reports `dismissed` then;
 * `confirmed` comes before that.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-confirm-dialog',
	styleUrl: './dialog.css',
	templateUrl: './confirm-dialog.html',
})
export class ConfirmDialogComponent {
	public readonly action = input.required<string>();
	/** The text of the button that changes nothing; without it, "Cancel". */
	public readonly keep = input<string>();
	public readonly heading = input.required<string>();
	public readonly text = input.required<string>();

	public readonly confirmed = output();
	public readonly dismissed = output();

	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

	public constructor() {
		afterNextRender(() => {
			const dialog = this.dialog().nativeElement;
			if (!dialog.open) dialog.showModal();
		});
	}

	protected confirm(): void {
		this.confirmed.emit();
		this.cancel();
	}

	protected cancel(): void {
		this.dialog().nativeElement.close();
	}
}
