/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { ListField } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { type Row, SectionViewDirective } from '#/projects/section-view';
import { DragTaskDirective, DropTasksDirective } from '#/tasks/drag-move';
import { TaskAddComponent } from '#/tasks/task-add';
import { TaskDueComponent } from '#/tasks/task-due';
import { TaskFocus } from '#/tasks/task-focus';
import { TaskMoveMenuComponent } from '#/tasks/task-move-menu';
import { TaskNameComponent } from '#/tasks/task-name';
import { TaskPeopleComponent } from '#/tasks/task-people';
import { TaskPriorityComponent } from '#/tasks/task-priority';
import { TaskRows } from '#/tasks/task-rows';
import { IconComponent } from '#/ui/icon';
import { StatusChipComponent } from '#/ui/status-chip';

/**
 * The tasks of a project as a list, section by section. Whoever may write adds, ticks off and moves
 * tasks here, by menu or by dragging.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		DragTaskDirective,
		DropTasksDirective,
		IconComponent,
		StatusChipComponent,
		TaskAddComponent,
		TaskDueComponent,
		TaskMoveMenuComponent,
		TaskNameComponent,
		TaskPeopleComponent,
		TaskPriorityComponent,
		TPipe,
	],
	providers: [TaskFocus, TaskRows],
	selector: 'app-task-list',
	styleUrl: './task-list.css',
	templateUrl: './task-list.html',
})
export class TaskListComponent extends SectionViewDirective {
	protected readonly isNumeric = ({ type }: ListField): boolean =>
		type === 'amount' || type === 'number';

	/**
	 * The sign of an amount may stand on a line of its own, so that its digits stay together in a
	 * narrow column.
	 *
	 * @param value - A value of a task.
	 * @returns Its text, null without one.
	 */
	protected textOf(value: Row['values'][number]): string | null {
		const { field, shown } = value;
		if (field.type !== 'amount' || shown.text === null) return shown.text;
		return shown.text.replace('\u00A0', ' ').replace(/€(?=\d)/u, '€\u200B');
	}

	/**
	 * @param column - A standard sort or the id of a field.
	 * @returns The direction its header names, null when the tasks are sorted by something else.
	 */
	protected ariaSort(column: string): 'ascending' | 'descending' | null {
		const { by, descending } = this.order();
		if (by !== column) return null;
		return descending ? 'descending' : 'ascending';
	}
}
