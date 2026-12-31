/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import type { Named, NamedRows } from '#/projects/named-rows';
import { IconComponent } from '#/ui/icon';

/**
 * The field for the name of a new row of `NamedRows`, with its button. What is put into it stands
 * between the two. The parent takes the name on `submitted`.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent],
	selector: 'app-row-adder',
	styleUrl: './project-settings.css',
	templateUrl: './row-adder.html',
})
export class RowAdderComponent {
	public readonly action = input.required<string>();
	/** The name of the button where its text alone does not say what for. */
	public readonly actionLabel = input<string | null>(null);
	public readonly label = input.required<string>();
	public readonly rows = input.required<NamedRows<Named>>();

	public readonly submitted = output();

	protected edit(event: Event): void {
		if (event.target instanceof HTMLInputElement) this.rows().typeNew(event.target.value);
	}

	protected submit(event: Event): void {
		event.preventDefault();
		this.submitted.emit();
	}
}
