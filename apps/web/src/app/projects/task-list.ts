import { ChangeDetectionStrategy, Component } from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';
import { SectionViewDirective } from '#/projects/section-view';
import { DragTaskDirective, DropTasksDirective } from '#/tasks/drag-move';
import { TaskAddComponent } from '#/tasks/task-add';
import { TaskDueComponent } from '#/tasks/task-due';
import { TaskFocus } from '#/tasks/task-focus';
import { TaskMoveMenuComponent } from '#/tasks/task-move-menu';
import { TaskNameComponent } from '#/tasks/task-name';
import { TaskPeopleComponent } from '#/tasks/task-people';
import { TaskPriorityComponent } from '#/tasks/task-priority';
import { TaskRows } from '#/tasks/task-rows';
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
export class TaskListComponent extends SectionViewDirective {}
