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
 * The tasks of a project as a board, one column for each section. Above 960 px the columns stand
 * side by side and only the board scrolls sideways; below, they follow one another. A card leaves
 * out what is not set.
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
	selector: 'app-task-board',
	styleUrl: './task-board.css',
	templateUrl: './task-board.html',
})
export class TaskBoardComponent extends SectionViewDirective {}
