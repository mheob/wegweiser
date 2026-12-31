import { computed, Injectable, signal } from '@angular/core';

import { originState, type TaskOrigin } from '#/tasks/task-origin';

/** What a task panel shares with the page around it. Provided by `TaskRoute`. */
@Injectable()
export class TaskRouteState {
	/** The page that closing the task leads to, `null` for its project. */
	public readonly from = signal<TaskOrigin | null>(null);
	/** The state of the links from one task to another: they keep the page to return to. */
	public readonly linkState = computed(() => originState(this.from()));
	/** The task that is being deleted here: that it is gone is no news. */
	public readonly deleting = signal<string | null>(null);
	private readonly source = signal<() => boolean>(() => false);
	/** Whether the server says that the open task is gone, or not for this person. */
	public readonly missing = computed(() => this.source()());
	/** The copy that was just made and opened, with the name it has. */
	public readonly copied = signal<{
		/** Who made it. */
		readonly account: string;
		readonly id: string;
		readonly name: string;
	} | null>(null);

	/** @param missing - What the page knows of its open task. */
	public watchMissing(missing: () => boolean): void {
		this.source.set(missing);
	}
}
