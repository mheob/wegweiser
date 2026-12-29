import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Priority } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';

/** The priority of a task as a word, with a flag when one is set. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-task-priority',
	styleUrl: './task-priority.css',
	templateUrl: './task-priority.html',
})
export class TaskPriorityComponent {
	public readonly priority = input.required<Priority>();

	protected readonly label = computed(() => `tasks.priority.${this.priority()}` as const);
}
