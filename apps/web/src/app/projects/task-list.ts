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
	 * narrow column. Where it comes first, the template puts the break after it.
	 *
	 * @param value - A value of a task.
	 * @returns Its text in the parts between which it may break.
	 */
	protected partsOf(value: Row['values'][number]): {
		readonly sign: string;
		readonly rest: string;
	} {
		const { field, shown } = value;
		const text = shown.text ?? '';
		if (field.type !== 'amount') return { rest: text, sign: '' };
		const end = /€(?=\d)/u.test(text) ? text.indexOf('€') + 1 : 0;
		return { rest: text.slice(end).replace('\u00A0', ' '), sign: text.slice(0, end) };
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
