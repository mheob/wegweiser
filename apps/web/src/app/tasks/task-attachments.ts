import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { type ApiErrorCode, hasLevel, type TaskDetail } from '@wegweiser/shared';

import { type ChangeQueue, FileList } from '#/files/file-list';
import type { FileOwner } from '#/files/file-owner';
import { TaskSaves } from '#/tasks/task-saves';

/** The files of a task, by the rights of the person. It needs the `TaskSaves` of the panel around it. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [FileList],
	selector: 'app-task-attachments',
	styles: ':host { display: block; }',
	templateUrl: './task-attachments.html',
})
export class TaskAttachments {
	public readonly task = input.required<TaskDetail>();
	/** The level of the heading, where it is not the one of its tag. */
	public readonly headingLevel = input<number | null>(null);

	private readonly saves = inject(TaskSaves);

	protected readonly owner = computed<FileOwner>(() => ({ id: this.task().id, kind: 'task' }));
	protected readonly refusal = computed<ApiErrorCode | null>(() => {
		if (this.task().archived) return 'project_archived';
		return hasLevel(this.task().level, 'write') ? null : 'forbidden';
	});
	protected readonly queue: ChangeQueue = (send, skipped) => {
		this.saves.queue(send, skipped);
	};
}
