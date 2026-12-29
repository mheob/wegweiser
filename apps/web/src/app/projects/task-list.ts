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
import type { MessageKey, ProjectDetail, Section, TaskSummary } from '@wegweiser/shared';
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
import { DragTaskDirective, DropTasksDirective, type TaskDrop } from '#/tasks/drag-move';
import { isOverdue, todayInBerlin } from '#/tasks/due-date';
import { TaskActions } from '#/tasks/task-actions';
import { indexAfterMove, isMine, moveForDrop, sortTasks } from '#/tasks/task-view';
import { SHOWS, SORTS, ViewSettings } from '#/tasks/view-settings';
import { IconComponent } from '#/ui/icon';
import { StatusChipComponent } from '#/ui/status-chip';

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
 * The tasks of a project as a list, section by section, with the order and filter of the person.
 * Whoever may write adds, ticks off and moves tasks here, by menu or by dragging. Changes do not
 * block each other: each tick is sent on its own, and a row shows what the person did until a load
 * of the project shows it too.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		'(document:click)': 'closeMenuOutside($event)',
		'(focusout)': 'menuLostFocus($event)',
		'(keydown.escape)': 'closeMenu($event)',
	},
	imports: [
		DragTaskDirective,
		DropTasksDirective,
		IconComponent,
		ProblemAlertComponent,
		RouterLink,
		StatusChipComponent,
		TPipe,
	],
	providers: [TaskActions],
	selector: 'app-task-list',
	styleUrl: './task-list.css',
	templateUrl: './task-list.html',
})
export class TaskListComponent {
	public readonly project = input.required<ProjectDetail>();

	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly session = inject(SessionStore);
	private readonly actions = inject(TaskActions);
	protected readonly view = inject(ViewSettings);

	protected readonly moving = this.actions.moving;
	protected readonly openMenu = signal<string | null>(null);
	protected readonly notice = this.actions.notice;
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

	protected readonly problems = this.actions.problems;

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
		this.actions.attach({
			projectId: () => this.project().id,
			// Not while the person types a new task: the alert is announced all the same.
			takesFocus: () => document.activeElement?.id.startsWith('task-new-') !== true,
		});
		effect(() => {
			const project = this.project();
			untracked(() => {
				this.keepFocus();
				this.actions.see(project.tasks);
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
		const pending = this.actions.ticks().get(task.id);
		// The first click is still on its way: the box keeps showing it.
		if (pending !== undefined && !pending.sent) {
			box.checked = pending.done;
			return;
		}
		const done = box.checked;
		if (await this.actions.tick(task, done)) this.settleTick(task, done);
		else box.checked = !done;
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
		this.openMenu.set(null);
		this.focusById(`task-move-${task.id}`);
		await this.actions.move(task, sectionId === undefined ? { index } : { index, sectionId });
	}

	/**
	 * A dropped task keeps the focus where it is. One that is gone is still sent: the refusal says so
	 * and loads again.
	 *
	 * @param drop - What was dropped where.
	 * @param drop.task - The task.
	 * @param drop.before - The task it was dropped before.
	 * @param sectionId - The section it was dropped on.
	 */
	protected async drop({ before, task }: TaskDrop, sectionId: string): Promise<void> {
		const to = moveForDrop({
			all: sectionTasks(this.project(), sectionId).map(({ id }) => id),
			before,
			id: task.id,
			manual: this.view.current().sort === 'manual',
			sectionId,
		});
		if (to === null || this.moving() !== null) return;
		this.openMenu.set(null);
		await this.actions.move(task, to);
	}

	protected async add(event: Event, sectionId: string, field: HTMLInputElement): Promise<void> {
		event.preventDefault();
		const parsed = createTaskSchema.safeParse({ name: field.value, sectionId });
		this.invalid.set(parsed.success ? null : sectionId);
		if (!parsed.success) {
			field.focus();
			return;
		}
		await this.send(sectionId, parsed.data.name, field);
	}

	/**
	 * Empties the field for the next name and sends this one; a refusal gives the name back.
	 *
	 * @param sectionId - The section.
	 * @param name - The name of the new task.
	 * @param field - Where it was typed.
	 */
	private async send(sectionId: string, name: string, field: HTMLInputElement): Promise<void> {
		const typed = field.value;
		field.value = '';
		const added = await this.actions.add(sectionId, name);
		if (added === 'refused' && field.value === '') field.value = typed;
	}

	private isShown(task: TaskSummary): boolean {
		const { onlyMine, show } = this.view.current();
		const me = this.session.me();
		if (onlyMine && (me === null || !isMine(task, me))) return false;
		if (show === 'all') return true;
		const tick = this.actions.ticks().get(task.id);
		// A row stays where it is until the server agreed.
		const done = tick === undefined ? isDone(task) : tick.sent === tick.done;
		return done === (show === 'done');
	}

	private row(task: TaskSummary, today: string, move: MoveTargets): Row {
		const tick = this.actions.ticks().get(task.id);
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
		// The page does not show the tick yet, so the rows are as before.
		const next = leaves && row?.contains(document.activeElement) === true ? this.after(task) : null;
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

	/**
	 * A load may move rows in the page, and the focus gets lost on the way: it goes back to where it
	 * was. This runs before the page shows the load.
	 */
	private keepFocus(): void {
		const focused = document.activeElement;
		if (focused === null || focused.id === '' || !this.host.nativeElement.contains(focused)) return;
		const { id } = focused;
		afterNextRender(
			() => {
				if (document.activeElement === document.body) this.focusById(id);
			},
			{ injector: this.injector },
		);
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
