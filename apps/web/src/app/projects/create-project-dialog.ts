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
import type { CreateProjectRequest } from '@wegweiser/shared';
import { createProjectSchema } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/**
 * The name of a new project. It opens as a modal dialog when it is created and reports with
 * `dismissed` when it was closed. The page closes it by removing it after a success; a refusal comes
 * back as `problem` and the dialog stays open.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, ProblemAlertComponent, TPipe],
	selector: 'app-create-project-dialog',
	styleUrl: './create-project-dialog.css',
	templateUrl: './create-project-dialog.html',
})
export class CreateProjectDialogComponent {
	public readonly busy = input(false);
	public readonly problem = input<string | null>(null);

	public readonly dismissed = output();
	public readonly submitted = output<CreateProjectRequest>();

	private readonly injector = inject(Injector);
	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
	private readonly nameField = viewChild.required<ElementRef<HTMLInputElement>>('nameField');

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
		const parsed = createProjectSchema.safeParse({ name: this.nameField().nativeElement.value });
		this.invalid.set(!parsed.success);
		if (parsed.success) this.submitted.emit(parsed.data);
		else
			afterNextRender(
				() => {
					this.nameField().nativeElement.focus();
				},
				{ injector: this.injector },
			);
	}

	protected cancel(): void {
		if (!this.busy()) this.dialog().nativeElement.close();
	}

	/**
	 * Esc must not close the dialog while the change runs: its answer would have nowhere to go.
	 *
	 * @param event - The `cancel` event of the dialog.
	 */
	protected keepOpenWhileBusy(event: Event): void {
		if (this.busy()) event.preventDefault();
	}
}
