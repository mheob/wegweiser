/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import type { ListField } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { SectionViewDirective } from '#/projects/section-view';
import { DragTaskDirective, DropTasksDirective } from '#/tasks/drag-move';
import { fieldOf, shownValue, type ShownValue } from '#/tasks/field-display';
import { shownColumns } from '#/tasks/project-view-settings';
import { TaskAddComponent } from '#/tasks/task-add';
import { TaskDueComponent } from '#/tasks/task-due';
import { TaskFocus } from '#/tasks/task-focus';
import { TaskMoveMenuComponent } from '#/tasks/task-move-menu';
import { TaskNameComponent } from '#/tasks/task-name';
import { TaskPeopleComponent } from '#/tasks/task-people';
import { TaskPriorityComponent } from '#/tasks/task-priority';
import { IconComponent } from '#/ui/icon';
import { SideScrollDirective } from '#/ui/side-scroll';
import { StatusChipComponent } from '#/ui/status-chip';

/** What a task has in a column. */
interface Value {
	readonly field: ListField;
	readonly shown: ShownValue;
}

const isNumeric = ({ type }: ListField): boolean => type === 'amount' || type === 'number';

/**
 * The sign of an amount may stand on a line of its own, so that its digits stay together in a narrow
 * column. Where it comes first, the template puts the break after it.
 *
 * @param value - A value of a task.
 * @returns Its text in the parts between which it may break.
 */
function partsOf(value: Value): { readonly sign: string; readonly rest: string } {
	const { field, shown } = value;
	const text = shown.text ?? '';
	if (field.type !== 'amount') return { rest: text, sign: '' };
	const end = /€(?=\d)/u.test(text) ? text.indexOf('€') + 1 : 0;
	return { rest: text.slice(end).replace('\u00A0', ' '), sign: text.slice(0, end) };
}

/** In rem, as some systems round them: each to full pixels. */
const WIDTH = { digit: 0.59, minus: 0.36, padding: 0.75, point: 0.24 } as const;

/**
 * @param digits - A number as it is shown.
 * @returns The width in rem of a column that keeps it on one line.
 */
function widthFor(digits: string): number {
	const points = digits.replaceAll(/[^.,]/gu, '').length;
	const minus = digits.startsWith('-') ? 1 : 0;
	const rest = digits.length - points - minus;
	return WIDTH.padding + rest * WIDTH.digit + points * WIDTH.point + minus * WIDTH.minus;
}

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
		SideScrollDirective,
		StatusChipComponent,
		TaskAddComponent,
		TaskDueComponent,
		TaskMoveMenuComponent,
		TaskNameComponent,
		TaskPeopleComponent,
		TaskPriorityComponent,
		TPipe,
	],
	providers: [TaskFocus],
	selector: 'app-task-list',
	styleUrl: './task-list.css',
	templateUrl: './task-list.html',
})
export class TaskListComponent extends SectionViewDirective {
	protected readonly isNumeric = isNumeric;
	protected readonly partsOf = partsOf;

	/** The fields that are columns. */
	protected readonly columns = computed<readonly ListField[]>(() => {
		const { fields, id } = this.project();
		return shownColumns(this.projectView.of(id), fields);
	});
	/** What each task has in the columns, by its id. */
	protected readonly values = computed<ReadonlyMap<string, readonly Value[]>>(() => {
		const columns = this.columns();
		const locale = this.i18n.locale();
		return new Map(
			this.project().tasks.map((task) => [
				task.id,
				columns.map((field) => ({
					field,
					shown: shownValue(fieldOf(field, task.values), this.translator, locale),
				})),
			]),
		);
	});
	/**
	 * The least width of the columns with numbers, by field: it follows the longest of the project, so
	 * that the sections stay in line, whatever the filters show.
	 */
	protected readonly widths = computed<ReadonlyMap<string, number>>(() => {
		const widths = new Map<string, number>();
		const values = [...this.values().values()].flat();
		for (const value of values.filter(({ field }) => isNumeric(field))) {
			const [digits = ''] = partsOf(value).rest.split(' ');
			widths.set(value.field.id, Math.max(widths.get(value.field.id) ?? 0, widthFor(digits)));
		}
		return widths;
	});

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
