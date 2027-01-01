import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SubtaskValues, TaskSummary } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { originState, type TaskOrigin } from '#/tasks/task-origin';
import { IconComponent } from '#/ui/icon';

/** How many of the sub-tasks that match are named. */
const MAX_FOUND = 3;

/**
 * The head of a task wherever tasks are listed: its grip, its tick box, its name as a link, the
 * sub-tasks that match a filter, and the numbers of its sub-tasks, comments and files. The grip
 * belongs to the `appDragTask` around it.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, RouterLink, TPipe],
	selector: 'app-task-name',
	styleUrl: './task-name.css',
	templateUrl: './task-name.html',
})
export class TaskNameComponent {
	public readonly task = input.required<TaskSummary>();
	public readonly done = input.required<boolean>();
	/** Whether the person may tick it off. */
	public readonly writable = input.required<boolean>();
	/** Whether it can be dragged. */
	public readonly movable = input.required<boolean>();
	/** The sub-tasks that match the filters in its place. */
	public readonly found = input<readonly SubtaskValues[]>([]);
	/** The page it is shown on, where that is not its project: closing the task returns there. */
	public readonly from = input<TaskOrigin | null>(null);
	/** The box that was clicked. */
	public readonly ticked = output<EventTarget | null>();

	protected readonly named = computed(() => this.found().slice(0, MAX_FOUND));
	protected readonly unnamed = computed(() => this.found().length - this.named().length);
	protected readonly state = computed(() => originState(this.from()));
}
