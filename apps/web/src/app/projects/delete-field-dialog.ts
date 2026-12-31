/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	output,
	viewChild,
} from '@angular/core';
import type { MessageKey } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';

type Kind = 'field' | 'option';

const TEXTS: Readonly<Record<Kind, { readonly text: MessageKey; readonly title: MessageKey }>> = {
	field: { text: 'projects.fields.deleteText', title: 'projects.fields.deleteTitle' },
	option: { text: 'projects.options.deleteText', title: 'projects.options.deleteTitle' },
};

/**
 * Asks before a field or an option is deleted and says on how many tasks it has a value. It opens as
 * a modal dialog when it is created and reports with `dismissed` when it was closed. The page closes
 * it by removing it after the deletion; a refusal comes back as `problem`, with the new number.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ProblemAlertComponent, TPipe],
	selector: 'app-delete-field-dialog',
	styleUrl: './dialog.css',
	templateUrl: './delete-field-dialog.html',
})
export class DeleteFieldDialogComponent {
	public readonly busy = input(false);
	public readonly kind = input.required<Kind>();
	public readonly name = input.required<string>();
	public readonly problem = input<string | null>(null);
	/** On how many tasks it has a value; `null` if the person may no longer know, nor delete it. */
	public readonly used = input.required<number | null>();

	public readonly confirmed = output();
	public readonly dismissed = output();

	private readonly i18n = inject(I18n);
	protected readonly title = computed(() => TEXTS[this.kind()].title);
	protected readonly consequence = computed(() => {
		const count = this.used();
		return count === null
			? this.i18n.translate('projects.fields.deleteAmount')
			: this.i18n.translate(TEXTS[this.kind()].text, { count });
	});
	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

	public constructor() {
		afterNextRender(() => {
			const dialog = this.dialog().nativeElement;
			if (!dialog.open) dialog.showModal();
		});
	}

	protected confirm(event: Event): void {
		event.preventDefault();
		if (!this.busy() && this.used() !== null) this.confirmed.emit();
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
