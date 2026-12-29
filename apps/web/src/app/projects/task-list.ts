/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	ElementRef,
	inject,
	Injector,
	input,
	signal,
	untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
	ApiErrorCode,
	CreateTaskRequest,
	MessageKey,
	ProjectDetail,
	Section,
	TaskSummary,
	Translator,
} from '@wegweiser/shared';
import {
	createTaskSchema,
	formatBerlinDate,
	hasLevel,
	intlTag,
	roleLabelKey,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { isOverdue, todayInBerlin } from '#/tasks/due-date';
import { indexAfterMove, isMine, sortTasks } from '#/tasks/task-view';
import { TasksApi } from '#/tasks/tasks-api';
import { SHOWS, SORTS, ViewSettings } from '#/tasks/view-settings';
import { IconComponent } from '#/ui/icon';
import { StatusChipComponent } from '#/ui/status-chip';

/**
 * A change that the loaded project does not show yet. `sent` says that the server agreed; `arrivals`
 * counts the loads since then that did not show it: the first may have been asked before the change.
 */
interface Unseen {
	readonly sent: boolean;
	readonly arrivals: number;
}

/** A task ticked off or reopened. */
interface Tick extends Unseen {
	readonly done: boolean;
}

/** A move of one task. */
interface Move extends Unseen {
	readonly taskId: string;
	readonly name: string;
	readonly sectionId: string;
	readonly index: number;
}

/** The loads after which the server is believed over our own change. */
const MAX_ARRIVALS = 2;

/** A refused change. */
interface Refusal {
	readonly name: string;
	readonly code: ApiErrorCode;
}

/** The last change that worked. */
interface Notice {
	readonly key: MessageKey;
	readonly name: string;
}

/** What the move menu of a task offers. */
interface MoveTargets {
	readonly up: number | null;
	readonly down: number | null;
	readonly sections: readonly Section[];
}

/** One task as the template shows it. */
interface Row {
	readonly task: TaskSummary;
	readonly done: boolean;
	/** A tick is on its way. */
	readonly busy: boolean;
	readonly overdue: boolean;
	readonly due: string | null;
	readonly priority: MessageKey;
	readonly responsible: readonly {
		readonly id: string;
		readonly name: string;
		readonly active: boolean;
	}[];
	readonly move: MoveTargets;
	readonly movable: boolean;
}

const sectionTasks = (project: ProjectDetail, sectionId: string | null): TaskSummary[] =>
	project.tasks.filter((task) => task.sectionId === sectionId);

const isDone = (task: TaskSummary): boolean => task.completedAt !== null;

/**
 * @param project - The loaded project.
 * @param move - A move the server agreed to.
 * @returns Whether the task is where it was sent, or at the end of that section.
 */
const shows = (project: ProjectDetail, move: Move): boolean => {
	const tasks = sectionTasks(project, move.sectionId);
	const at = tasks.findIndex(({ id }) => id === move.taskId);
	return at === Math.min(move.index, tasks.length - 1);
};

/**
 * The tasks of a project as a list, section by section, with the order and filter of the person.
 * Whoever may write adds, ticks off and moves tasks here. Changes do not block each other: each tick
 * is sent on its own, and a row shows what the person did until a load of the project shows it too.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		'(document:click)': 'closeMenuOutside($event)',
		'(focusout)': 'menuLostFocus($event)',
		'(keydown.escape)': 'closeMenu($event)',
	},
	imports: [IconComponent, ProblemAlertComponent, RouterLink, StatusChipComponent, TPipe],
	selector: 'app-task-list',
	styleUrl: './task-list.css',
	templateUrl: './task-list.html',
})
export class TaskListComponent {
	public readonly project = input.required<ProjectDetail>();

	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly projectsApi = inject(ProjectsApi);
	private readonly session = inject(SessionStore);
	private readonly tasksApi = inject(TasksApi);
	protected readonly view = inject(ViewSettings);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	private readonly ticks = signal<ReadonlyMap<string, Tick>>(new Map());
	private readonly refusals = signal<ReadonlyMap<string, Refusal>>(new Map());
	/** New tasks are sent one after the other, so they keep the order they were typed in. */
	private creations: Promise<void> = Promise.resolve();
	/** New tasks that are not answered yet. */
	private adding = 0;

	/** One move at a time: its index is only right for the order that is loaded. */
	protected readonly moving = signal<Move | null>(null);
	protected readonly openMenu = signal<string | null>(null);
	protected readonly notice = signal<Notice | null>(null);
	/** The section whose field for a new task has no name. */
	protected readonly invalid = signal<string | null>(null);

	protected readonly sorts = SORTS.map((value) => ({
		key: `tasks.view.sort.${value}` as const,
		value,
	}));

	protected readonly shows = SHOWS.map((value) => ({
		key: `tasks.view.show.${value}` as const,
		value,
	}));

	protected readonly canWrite = computed(
		() => !this.project().archived && hasLevel(this.project().level, 'write'),
	);

	protected readonly problems = computed(() =>
		[...this.refusals()].map(([key, { code, name }]) => ({
			key,
			text: this.i18n.translate('tasks.list.refused', {
				name,
				reason: projectsProblemText(code, this.translator),
			}),
		})),
	);

	protected readonly sections = computed(() => {
		const project = this.project();
		const { sort } = this.view.current();
		const manual = sort === 'manual';
		const tag = intlTag(this.i18n.locale());
		const today = todayInBerlin(new Date());
		return project.sections.map((section) => {
			const all = sectionTasks(project, section.id);
			const visible = sortTasks(
				all.filter((task) => this.isShown(task)),
				sort,
				tag,
			);
			const ids = { all: all.map(({ id }) => id), visible: visible.map(({ id }) => id) };
			const others = project.sections.filter((other) => other.id !== section.id);
			return {
				empty: all.length === 0,
				id: section.id,
				name: section.name,
				rows: visible.map((task) => {
					const move: MoveTargets = {
						down: manual ? indexAfterMove({ ...ids, direction: 'down', id: task.id }) : null,
						sections: others,
						up: manual ? indexAfterMove({ ...ids, direction: 'up', id: task.id }) : null,
					};
					return this.row(task, today, move);
				}),
			};
		});
	});

	public constructor() {
		effect(() => {
			const project = this.project();
			untracked(() => {
				this.seeTicks(project);
				this.seeMove(project);
			});
		});
	}

	protected chooseMine(box: EventTarget | null): void {
		if (box instanceof HTMLInputElement) this.view.change({ onlyMine: box.checked });
	}

	protected choose(setting: 'show' | 'sort', select: EventTarget | null): void {
		if (!(select instanceof HTMLSelectElement)) return;
		if (setting === 'sort') {
			const sort = SORTS.find((value) => value === select.value);
			if (sort !== undefined) this.view.change({ sort });
		} else {
			const show = SHOWS.find((value) => value === select.value);
			if (show !== undefined) this.view.change({ show });
		}
	}

	protected async tick(task: TaskSummary, box: EventTarget | null): Promise<void> {
		if (!(box instanceof HTMLInputElement)) return;
		const pending = this.ticks().get(task.id);
		// The first click is still on its way: the box keeps showing it.
		if (pending !== undefined && !pending.sent) {
			box.checked = pending.done;
			return;
		}
		await this.sendTick(task, box);
	}

	protected toggleMenu(taskId: string): void {
		this.openMenu.update((open) => (open === taskId ? null : taskId));
	}

	/**
	 * Escape in an open move menu closes it and goes back to its button.
	 *
	 * @param event - The key press.
	 */
	protected closeMenu(event: Event): void {
		const open = this.openMenu();
		if (open === null || !this.isInMenu(event.target)) return;
		event.stopPropagation();
		this.openMenu.set(null);
		this.focusById(`task-move-${open}`);
	}

	/**
	 * The focus left the open menu for another control.
	 *
	 * @param event - The `focusout` event.
	 */
	protected menuLostFocus(event: FocusEvent): void {
		const { relatedTarget, target } = event;
		// Without a new focus, for example a click in Safari, `closeMenuOutside` decides.
		if (relatedTarget === null || !this.isInMenu(target)) return;
		if (!this.isInMenu(relatedTarget)) this.openMenu.set(null);
	}

	protected closeMenuOutside(event: Event): void {
		if (!this.isInMenu(event.target)) this.openMenu.set(null);
	}

	/**
	 * @param target - Where an event happened.
	 * @returns Whether that is the open menu or its button.
	 */
	private isInMenu(target: EventTarget | null): boolean {
		const open = this.openMenu();
		if (open === null || !(target instanceof Node)) return false;
		return this.element(`task-actions-${open}`)?.contains(target) === true;
	}

	/**
	 * @param task - The task.
	 * @param sectionId - The other section; the task goes to its end.
	 */
	protected async moveTo(task: TaskSummary, sectionId: string): Promise<void> {
		await this.move(task, sectionTasks(this.project(), sectionId).length, sectionId);
	}

	protected async move(task: TaskSummary, index: number, sectionId?: string): Promise<void> {
		if (this.moving() !== null) return;
		const move = this.startMove(task, index, sectionId ?? task.sectionId ?? '');
		const result = await this.tasksApi.move(
			task.id,
			sectionId === undefined ? { index } : { index, sectionId },
		);
		if (!result.ok) {
			this.moving.set(null);
			this.refuse(task.id, task.name, result.error);
			return;
		}
		this.notice.set({ key: 'tasks.list.moved', name: task.name });
		this.moving.set({ ...move, sent: true });
	}

	protected add(event: Event, sectionId: string, field: HTMLInputElement): void {
		event.preventDefault();
		const parsed = createTaskSchema.safeParse({ name: field.value, sectionId });
		this.invalid.set(parsed.success ? null : sectionId);
		if (!parsed.success) {
			field.focus();
			return;
		}
		this.queue(parsed.data, field);
	}

	/**
	 * Empties the field for the next name and sends this one.
	 *
	 * @param request - The new task.
	 * @param field - Gets the typed name back after a refusal.
	 */
	private queue(request: CreateTaskRequest, field: HTMLInputElement): void {
		const typed = field.value;
		field.value = '';
		this.clearRefusal(`new:${request.name}`);
		this.adding += 1;
		const previous = this.creations;
		this.creations = this.create(previous, request, () => {
			if (field.value === '') field.value = typed;
		});
	}

	/**
	 * Sends the new task once the ones typed before it are through.
	 *
	 * @param previous - The creations before.
	 * @param request - The new task.
	 * @param giveBack - Puts the typed name back after a refusal.
	 */
	private async create(
		previous: Promise<void>,
		request: CreateTaskRequest,
		giveBack: () => void,
	): Promise<void> {
		await previous;
		const result = await this.tasksApi.create(this.project().id, request);
		this.adding -= 1;
		if (!result.ok) {
			giveBack();
			this.refuse(`new:${request.name}`, request.name, result.error);
			return;
		}
		// A new task is open and nobody is responsible for it yet.
		const { onlyMine, show } = this.view.current();
		const hidden = onlyMine || show === 'done';
		this.notice.set({
			key: hidden ? 'tasks.list.addedHidden' : 'tasks.list.added',
			name: request.name,
		});
	}

	private startMove(task: TaskSummary, index: number, sectionId: string): Move {
		const move = {
			arrivals: 0,
			index,
			name: task.name,
			sectionId,
			sent: false,
			taskId: task.id,
		};
		this.moving.set(move);
		this.openMenu.set(null);
		this.clearRefusal(task.id);
		this.focusById(`task-move-${task.id}`);
		return move;
	}

	private async sendTick(task: TaskSummary, box: HTMLInputElement): Promise<void> {
		const done = box.checked;
		this.clearRefusal(task.id);
		this.setTick(task.id, { arrivals: 0, done, sent: false });
		const result = await (done ? this.tasksApi.complete(task.id) : this.tasksApi.reopen(task.id));
		if (result.ok) {
			this.settleTick(task, done);
			return;
		}
		box.checked = !done;
		this.setTick(task.id, null);
		this.refuse(task.id, task.name, result.error);
	}

	private isShown(task: TaskSummary): boolean {
		const { onlyMine, show } = this.view.current();
		const me = this.session.me();
		if (onlyMine && (me === null || !isMine(task, me))) return false;
		if (show === 'all') return true;
		const tick = this.ticks().get(task.id);
		// A row stays where it is until the server agreed.
		const done = tick === undefined ? isDone(task) : tick.sent === tick.done;
		return done === (show === 'done');
	}

	private row(task: TaskSummary, today: string, move: MoveTargets): Row {
		const tick = this.ticks().get(task.id);
		const done = tick?.done ?? isDone(task);
		const locale = this.i18n.locale();
		return {
			busy: tick !== undefined && !tick.sent,
			done,
			due: task.due === null ? null : formatBerlinDate(new Date(`${task.due}T12:00:00Z`), locale),
			movable: move.up !== null || move.down !== null || move.sections.length > 0,
			move,
			overdue: !done && isOverdue(task.due, today),
			priority: `tasks.priority.${task.priority}` as const,
			responsible: task.responsible.map((entry) =>
				entry.kind === 'role'
					? { active: true, id: entry.role, name: this.i18n.translate(roleLabelKey(entry.role)) }
					: {
							active: entry.person.active,
							id: entry.person.id,
							name: entry.person.name ?? this.i18n.translate('audit.deletedPerson'),
						},
			),
			task,
		};
	}

	/**
	 * The server agreed to a tick: the row may leave the view. The focus goes on to the next task
	 * then, but only if it is still in that row.
	 *
	 * @param task - The task.
	 * @param done - Whether it was ticked off or reopened.
	 */
	private settleTick(task: TaskSummary, done: boolean): void {
		const { show } = this.view.current();
		const leaves = show !== 'all' && done !== (show === 'done');
		const row = this.element(`task-row-${task.id}`);
		const next = leaves && row?.contains(document.activeElement) === true ? this.after(task) : null;
		this.notice.set({
			key: done ? 'tasks.list.completed' : 'tasks.list.reopened',
			name: task.name,
		});
		const loaded = this.project().tasks.find(({ id }) => id === task.id);
		const seen = loaded !== undefined && isDone(loaded) === done;
		this.setTick(task.id, seen ? null : { arrivals: 0, done, sent: true });
		if (next !== null) this.focusAfterRender(next);
	}

	/**
	 * @param task - A task whose row is about to go.
	 * @returns The id of what takes the focus: the next tick box, the one before, or the field for a
	 *   new task of the section.
	 */
	private after(task: TaskSummary): string {
		const boxes = [...this.host.nativeElement.querySelectorAll('[id^="task-check-"]')].map(
			({ id }) => id,
		);
		const own = boxes.indexOf(`task-check-${task.id}`);
		const near: readonly (string | undefined)[] = [boxes[own + 1], boxes[own - 1]];
		return near.find((id) => id !== undefined) ?? `task-new-${String(task.sectionId)}`;
	}

	private seeTicks(project: ProjectDetail): void {
		for (const [taskId, tick] of this.ticks()) {
			if (tick.sent) this.seeTick(project, taskId, tick);
		}
	}

	private seeTick(project: ProjectDetail, taskId: string, tick: Tick): void {
		const task = project.tasks.find(({ id }) => id === taskId);
		const arrivals = tick.arrivals + 1;
		const over = task === undefined || isDone(task) === tick.done || arrivals >= MAX_ARRIVALS;
		this.setTick(taskId, over ? null : { ...tick, arrivals });
	}

	private seeMove(project: ProjectDetail): void {
		const move = this.moving();
		if (move === null || !move.sent) return;
		const arrivals = move.arrivals + 1;
		if (!shows(project, move) && arrivals < MAX_ARRIVALS) {
			this.moving.set({ ...move, arrivals });
			return;
		}
		this.moving.set(null);
		this.keepFocusOnMoved(move.taskId);
	}

	/**
	 * The row moved in the page and may have lost the focus on the way.
	 *
	 * @param taskId - The moved task.
	 */
	private keepFocusOnMoved(taskId: string): void {
		const focused = document.activeElement;
		const row = this.element(`task-row-${taskId}`);
		if (focused === document.body || row?.contains(focused) === true) {
			this.focusAfterRender(`task-move-${taskId}`);
		}
	}

	private setTick(taskId: string, tick: Tick | null): void {
		this.ticks.update((all) => {
			const next = new Map(all);
			if (tick === null) next.delete(taskId);
			else next.set(taskId, tick);
			return next;
		});
	}

	private refuse(key: string, name: string, code: ApiErrorCode): void {
		this.refusals.update((all) => new Map(all).set(key, { code, name }));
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
		const busy = this.adding > 0 || [...this.ticks().values()].some((tick) => !tick.sent);
		this.refusals.update((all) => {
			const next = new Map(busy ? all : []);
			next.delete(key);
			return next;
		});
	}

	private element(id: string): HTMLElement | null {
		return this.host.nativeElement.querySelector<HTMLElement>(`#${id}`);
	}

	private focusById(id: string): void {
		this.element(id)?.focus();
	}

	private focusAfterRender(id: string): void {
		afterNextRender(
			() => {
				this.focusById(id);
			},
			{ injector: this.injector },
		);
	}
}
