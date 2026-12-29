/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/** A person or role that can be ticked. */
interface PickerOption {
	/** `person` or `role`, for the id of the box. */
	readonly kind: 'person' | 'role';
	readonly id: string;
	readonly name: string;
	readonly checked: boolean;
	/** Chosen earlier, but cannot be chosen anew. */
	readonly inactive: boolean;
}

interface PickerChange {
	readonly option: PickerOption;
	readonly checked: boolean;
}

/**
 * Chooses people and roles: the closed line names who is chosen, opened it offers a box for each.
 * Every tick is reported at once.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-person-picker',
	styleUrl: './person-picker.css',
	templateUrl: './person-picker.html',
})
export class PersonPickerComponent {
	/** The id of the element, the prefix of the ids of its boxes. */
	public readonly name = input.required<string>();
	public readonly summaryKey = input.required<
		'tasks.panel.changeInvolved' | 'tasks.panel.changeResponsible'
	>();
	public readonly options = input.required<readonly PickerOption[]>();
	public readonly problem = input<string | null>(null);

	public readonly changed = output<PickerChange>();

	protected readonly chosen = computed(() =>
		this.options()
			.filter((option) => option.checked)
			.map((option) => option.name)
			.join(', '),
	);

	protected toggle(option: PickerOption, box: EventTarget | null): void {
		if (box instanceof HTMLInputElement) this.changed.emit({ checked: box.checked, option });
	}
}

export type { PickerChange, PickerOption };
