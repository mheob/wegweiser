/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { createTaskSchema } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { TaskActions } from '#/tasks/task-actions';
import { IconComponent } from '#/ui/icon';

/**
 * The field for a new task of a section, below its heading with the id `section-` and the section.
 * It needs the `TaskActions` of the page around it.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-task-add',
	styleUrl: './task-add.css',
	templateUrl: './task-add.html',
})
export class TaskAddComponent {
	public readonly sectionId = input.required<string>();

	private readonly actions = inject(TaskActions);
	/** The field has no name. */
	protected readonly invalid = signal(false);

	protected async add(event: Event, field: HTMLInputElement): Promise<void> {
		event.preventDefault();
		const sectionId = this.sectionId();
		const parsed = createTaskSchema.safeParse({ name: field.value, sectionId });
		this.invalid.set(!parsed.success);
		if (!parsed.success) {
			field.focus();
			return;
		}
		await this.send(sectionId, parsed.data.name, field);
	}

	/**
	 * Empties the field for the next name and sends this one; a refusal gives the name back.
	 *
	 * @param sectionId - The section.
	 * @param name - The name of the new task.
	 * @param field - Where it was typed.
	 */
	private async send(sectionId: string, name: string, field: HTMLInputElement): Promise<void> {
		const typed = field.value;
		field.value = '';
		const added = await this.actions.add(sectionId, name);
		if (added === 'refused' && field.value === '') field.value = typed;
	}
}
