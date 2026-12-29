/* oxlint-disable typescript/prefer-readonly-parameter-types -- map and task types are mutable */
import { computed, inject, Injectable, signal, untracked } from '@angular/core';
import type {
	ApiErrorCode,
	CreateTaskRequest,
	MessageKey,
	MoveTaskRequest,
	TaskSummary,
	Translator,
} from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { TasksApi } from '#/tasks/tasks-api';
import { ViewSettings } from '#/tasks/view-settings';

/**
 * A task ticked off or reopened that the loaded tasks may not show yet. `sent` says that the server
 * agreed; `arrivals` counts the loads since then that did not show it: the first may have been asked
 * before the change.
 */
interface Tick {
	readonly done: boolean;
	readonly sent: boolean;
	readonly arrivals: number;
}

/** A move that is on its way or not loaded yet. */
interface Move {
	/** The server agreed; the next load ends the move. */
	readonly sent: boolean;
}

/** The loads after which the server is believed over our own change. */
const MAX_ARRIVALS = 2;

/** A refused change. */
interface Refusal {
	readonly name: string;
	readonly code: ApiErrorCode;
	readonly takesFocus: boolean;
}

/** The last change that worked. */
interface Notice {
	readonly key: MessageKey;
	readonly name: string;
}

/** What a change needs to know of a task. */
interface ActionTask {
	readonly id: string;
	readonly name: string;
}

/** What the page that shows the tasks knows. */
interface ActionsPage {
	/** The project new tasks go to; a page that adds none leaves it out. */
	readonly projectId?: () => string;
	/** Whether a refusal that arrives now may take the focus. */
	readonly takesFocus?: () => boolean;
}

/** How a new task ended: `dropped` was never sent. */
type Added = 'added' | 'dropped' | 'refused';

/**
 * Ticks off, moves and adds tasks for one page. Provide it in the component that shows the tasks, so
 * that its state ends with it. Changes do not block each other: each tick is sent on its own, and the
 * page shows what the person did until a load shows it too (`see`). The focus stays with the page.
 */
@Injectable()
export class TaskActions {
	private readonly i18n = inject(I18n);
	private readonly projectsApi = inject(ProjectsApi);
	private readonly session = inject(SessionStore);
	private readonly tasksApi = inject(TasksApi);
	private readonly view = inject(ViewSettings);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);
	private page: ActionsPage = {};

	private readonly pending = signal<ReadonlyMap<string, Tick>>(new Map());
	private readonly current = signal<Move | null>(null);
	private readonly last = signal<Notice | null>(null);
	private readonly refusals = signal<ReadonlyMap<string, Refusal>>(new Map());
	/** New tasks are sent one after the other, so they keep the order they were typed in. */
	private creations: Promise<unknown> = Promise.resolve();
	/** New tasks that are not answered yet. */
	private adding = 0;

	public readonly ticks = this.pending.asReadonly();
	/** One move at a time: its index is only right for the order that is loaded. */
	public readonly moving = this.current.asReadonly();
	public readonly notice = this.last.asReadonly();
	public readonly problems = computed(() =>
		[...this.refusals()].map(([key, { code, name, takesFocus }]) => ({
			key,
			takesFocus,
			text: this.i18n.translate('tasks.list.refused', {
				name,
				reason: projectsProblemText(code, this.translator),
			}),
		})),
	);

	/** @param page - What the page knows. */
	public attach(page: ActionsPage): void {
		this.page = page;
	}

	/**
	 * Ticks a task off or reopens it. Nothing happens while an earlier tick of it is on its way.
	 *
	 * @param task - The task.
	 * @param done - Whether it is ticked off or reopened.
	 * @returns Whether the server agreed to this tick.
	 */
	public async tick(task: ActionTask, done: boolean): Promise<boolean> {
		if (this.pending().get(task.id)?.sent === false) return false;
		this.clearRefusal(task.id);
		this.setTick(task.id, { arrivals: 0, done, sent: false });
		const result = await (done ? this.tasksApi.complete(task.id) : this.tasksApi.reopen(task.id));
		if (result.ok) {
			this.settleTick(task, done);
			return true;
		}
		this.setTick(task.id, null);
		this.refuse(task.id, task.name, result.error);
		return false;
	}

	/**
	 * Moves a task. Nothing happens while another move is not loaded yet.
	 *
	 * @param task - The task.
	 * @param to - Its new place, and the section where that is another one.
	 */
	public async move(task: ActionTask, to: Readonly<MoveTaskRequest>): Promise<void> {
		if (this.current() !== null) return;
		this.current.set({ sent: false });
		this.clearRefusal(task.id);
		const result = await this.tasksApi.move(task.id, to);
		if (result.ok) {
			this.last.set({ key: 'tasks.list.moved', name: task.name });
			this.current.set({ sent: true });
			return;
		}
		this.current.set(null);
		this.refuse(task.id, task.name, result.error);
	}

	/**
	 * Sends a new task once the ones added before it are through.
	 *
	 * @param sectionId - The section.
	 * @param name - A valid name.
	 * @returns How it ended.
	 */
	public async add(sectionId: string, name: string): Promise<Added> {
		this.clearRefusal(`new:${name}`);
		this.adding += 1;
		const added = this.create(
			{ account: this.session.me()?.id, previous: this.creations },
			{ name, sectionId },
		);
		this.creations = added;
		return added;
	}

	/**
	 * Ends what a load shows: ticks it agrees with, and a move the server agreed to.
	 *
	 * @param tasks - The loaded tasks.
	 */
	public see(tasks: readonly TaskSummary[]): void {
		untracked(() => {
			for (const [taskId, tick] of this.pending()) {
				if (tick.sent) this.seeTick(tasks, taskId, tick);
			}
			if (this.current()?.sent === true) this.current.set(null);
		});
	}

	/**
	 * @param after - What it waits for and who typed it.
	 * @param after.account - Who typed it.
	 * @param after.previous - The creations before.
	 * @param request - The new task.
	 * @returns How it ended.
	 */
	private async create(
		{
			account,
			previous,
		}: { readonly account: string | undefined; readonly previous: Promise<unknown> },
		request: Extract<CreateTaskRequest, { sectionId: string }>,
	): Promise<Added> {
		await previous;
		// Another account meanwhile: what this one typed is not sent in its name.
		if (this.session.me()?.id === account) return this.send(request);
		this.adding -= 1;
		return 'dropped';
	}

	private async send(request: Extract<CreateTaskRequest, { sectionId: string }>): Promise<Added> {
		const projectId = this.page.projectId?.();
		if (projectId === undefined) throw new Error('This page has no project for new tasks.');
		const result = await this.tasksApi.create(projectId, request);
		this.adding -= 1;
		if (!result.ok) {
			this.refuse(`new:${request.name}`, request.name, result.error);
			return 'refused';
		}
		this.noteAdded(request.name);
		return 'added';
	}

	private noteAdded(name: string): void {
		// A new task is open and nobody is responsible for it yet.
		const { onlyMine, show } = this.view.current();
		const hidden = onlyMine || show === 'done';
		this.last.set({ key: hidden ? 'tasks.list.addedHidden' : 'tasks.list.added', name });
	}

	private settleTick(task: ActionTask, done: boolean): void {
		this.last.set({ key: done ? 'tasks.list.completed' : 'tasks.list.reopened', name: task.name });
		// Even when the loaded tasks agree: a load asked before this change may still arrive.
		this.setTick(task.id, { arrivals: 0, done, sent: true });
	}

	private seeTick(tasks: readonly TaskSummary[], taskId: string, tick: Tick): void {
		const task = tasks.find(({ id }) => id === taskId);
		const arrivals = tick.arrivals + 1;
		const over =
			task === undefined || (task.completedAt !== null) === tick.done || arrivals >= MAX_ARRIVALS;
		this.setTick(taskId, over ? null : { ...tick, arrivals });
	}

	private setTick(taskId: string, tick: Tick | null): void {
		this.pending.update((all) => {
			const next = new Map(all);
			if (tick === null) next.delete(taskId);
			else next.set(taskId, tick);
			return next;
		});
	}

	private refuse(key: string, name: string, code: ApiErrorCode): void {
		const takesFocus = this.page.takesFocus?.() ?? true;
		this.refusals.update((all) => new Map(all).set(key, { code, name, takesFocus }));
		// What is shown is out of date, or the rights changed.
		this.projectsApi.reload();
	}

	/**
	 * Messages of earlier changes go when a new one starts. While another change still runs, only the
	 * one about the same thing goes, so a refusal is not lost before it was read.
	 *
	 * @param key - What the new change is about.
	 */
	private clearRefusal(key: string): void {
		const busy = this.adding > 0 || [...this.pending().values()].some((tick) => !tick.sent);
		this.refusals.update((all) => {
			const next = new Map(busy ? all : []);
			next.delete(key);
			return next;
		});
	}
}

export type { ActionsPage, ActionTask, Added, Tick };
