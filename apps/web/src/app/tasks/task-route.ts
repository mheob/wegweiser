/* oxlint-disable typescript/prefer-readonly-parameter-types -- router types are mutable */
/* oxlint-disable import/max-dependencies -- the page puts the project, the task and what is left of one together */
import {
	afterEveryRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	Injector,
	linkedSignal,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { richTextToPlainText, type TaskDetail } from '@wegweiser/shared';
import { filter, scan, startWith } from 'rxjs';

import { isMissing, lastLoaded } from '#/api/last-loaded';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { AttachmentUploads } from '#/files/attachment-uploads';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { NotFoundPage } from '#/pages/not-found-page';
import { ProjectPage } from '#/projects/project-page';
import { ProjectsApi } from '#/projects/projects-api';
import { CommentDrafts } from '#/tasks/comment-drafts';
import { LostSaves } from '#/tasks/lost-saves';
import { LostSavesComponent } from '#/tasks/lost-saves-list';
import { originOf, type TaskOrigin, TaskReturn } from '#/tasks/task-origin';
import { TaskPanelComponent } from '#/tasks/task-panel';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TasksApi } from '#/tasks/tasks-api';
import { IconComponent } from '#/ui/icon';

/** What the address names. */
interface Address {
	/** The page the task was opened from; `null` for its project. */
	readonly from: TaskOrigin | null;
	/** The task that was opened there: another one may follow it in the panel. */
	readonly opened: string | null;
	readonly projectId: string | null;
	readonly taskId: string | null;
}

/**
 * A project, and the task of the address beside its list above 960 px, alone below. It serves both
 * addresses, so the list stays as it is while a task opens and closes. Closing returns the focus to
 * the row, or to the page the task was opened from. A task that is gone leads back to its project with
 * a message.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		IconComponent,
		LostSavesComponent,
		NotFoundPage,
		ProblemAlertComponent,
		ProjectPage,
		TaskPanelComponent,
		TPipe,
	],
	providers: [TaskRouteState],
	selector: 'app-task-route',
	styleUrl: './task-route.css',
	templateUrl: './task-route.html',
})
export class TaskRoute {
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly projects = inject(ProjectsApi);
	private readonly route = inject(ActivatedRoute);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);
	private readonly drafts = inject(CommentDrafts);
	private readonly lostSaves = inject(LostSaves);
	private readonly uploads = inject(AttachmentUploads);
	/** The task that was loaded last: a gone one no longer tells its name and sub-tasks. */
	private loaded: TaskDetail | null = null;
	private readonly state = inject(TaskRouteState);
	private readonly taskReturn = inject(TaskReturn);

	private readonly address = toSignal(
		this.router.events.pipe(
			filter((event) => event instanceof NavigationEnd),
			startWith(null),
			scan((before: Address | null) => this.readAddress(before), null),
			filter((address) => address !== null),
		),
		{ requireSync: true },
	);
	protected readonly taskId = computed(() => this.address().taskId);
	private readonly resource = inject(TasksApi).task(this.taskId);
	private readonly projectPage = viewChild(ProjectPage);

	protected readonly missing = computed(() => isMissing(this.resource.error()));
	/** The loaded task of the address; through a failed load the last one, after a 404 none. */
	protected readonly task = lastLoaded(
		this.resource,
		() => `${this.session.me()?.id ?? ''}/${this.taskId() ?? ''}`,
		this.missing,
	);
	/** The panel is made anew for another task or account. */
	protected readonly panelKey = computed(() => `${this.session.me()?.id ?? ''}/${this.task()?.id}`);
	/** The project behind the list: the one of the address or of the task. */
	protected readonly projectId = linkedSignal<
		{ account: string | undefined; named: string | null },
		string | null
	>({
		computation: ({ account, named }, previous) =>
			named ??
			(previous !== undefined && previous.source.account === account ? previous.value : null),
		source: () => ({
			account: this.session.me()?.id,
			named: this.address().projectId ?? this.task()?.projectId ?? null,
		}),
	});
	protected readonly outdated = computed(() => !this.resource.hasValue());
	protected readonly failed = computed(() => this.resource.error() !== undefined);
	/** The project in which a task turned out to be gone. */
	private readonly goneIn = signal<string | null>(null);
	protected readonly gone = computed(
		() =>
			this.goneIn() !== null &&
			this.goneIn() === this.projectId() &&
			this.projectPage()?.missing() !== true,
	);
	/** The name of the open task, if it is a copy that was just made. */
	protected readonly copied = computed(() => {
		const copy = this.state.copied();
		const own = copy !== null && copy.account === this.session.me()?.id;
		return own && copy.id === this.taskId() ? copy.name : null;
	});
	/** The person has no access to the project any more. */
	protected readonly hidden = computed(() => this.projectPage()?.missing() === true);

	public constructor() {
		this.state.watchMissing(this.missing);
		effect(() => {
			const taskId = this.taskId();
			const missing = this.missing();
			const projectId = this.projectId();
			const deleting = this.state.deleting();
			if (taskId === null || !missing || deleting === taskId) return;
			untracked(() => {
				this.reportUnsent(taskId);
				if (projectId === null) return;
				this.goneIn.set(projectId);
				// oxlint-disable-next-line eslint/no-void -- the router reports its own failures
				void this.router.navigate(['/projekte', projectId], { replaceUrl: true });
			});
		});

		// The row of the task that was open, and of its parent for a sub-task.
		let open: string | null = null;
		let row: string | null = null;
		effect(() => {
			const taskId = this.taskId();
			const task = this.task();
			untracked(() => {
				// Said once: not again when the copy is opened later.
				if (taskId !== open && this.state.copied()?.id !== taskId) this.state.copied.set(null);
				if (taskId !== null) {
					if (taskId !== open) {
						this.goneIn.set(null);
						this.lostSaves.removeSeen();
					}
					if (task?.id === taskId) row = this.remember(task);
					else if (taskId !== open) row ??= taskId;
				} else if (open !== null) {
					this.returnFocus(row ?? open, open);
					row = null;
				}
				open = taskId;
			});
		});

		inject(DestroyRef).onDestroy(() => {
			const { from, opened } = this.address();
			const next = this.router.currentNavigation()?.finalUrl?.toString();
			if (from !== null && opened !== null && next === from) this.taskReturn.leave(from, opened);
		});
	}

	protected retry(): void {
		this.projects.reload();
	}

	/**
	 * @param task - The loaded task of the address.
	 * @returns The id of the row that stands for it: its own, or its parent's.
	 */
	private remember(task: TaskDetail): string {
		this.loaded = task;
		return task.parentId ?? task.id;
	}

	/**
	 * Hands on what was written in the comments of a task that is gone, and of its sub-tasks, and the
	 * files that were chosen for them.
	 *
	 * @param taskId - The task.
	 */
	private reportUnsent(taskId: string): void {
		const account = this.session.me()?.id;
		if (account === undefined) return;
		const loaded = this.loaded?.id === taskId ? this.loaded : null;
		const tasks = [{ id: taskId, name: loaded?.name ?? '' }, ...(loaded?.children ?? [])];
		for (const { id, name } of tasks) {
			this.uploads.giveUp({ id, kind: 'task' });
			for (const body of this.drafts.takeUnsent(id)) {
				const text = richTextToPlainText(body);
				const field = this.i18n.translate('tasks.comments.heading');
				this.lostSaves.add({ account, code: 'not_found', field, name, text });
			}
		}
	}

	/**
	 * @param before - The address before.
	 * @returns What the address names now, and where its task was opened.
	 */
	private readAddress(before: Address | null): Address {
		const child = this.route.snapshot.firstChild;
		const id = child?.paramMap.get('id') ?? null;
		const isTask = child?.routeConfig?.path?.startsWith('aufgaben') === true;
		// The navigation that made this page has not ended yet.
		const navigation = this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation();
		const from = isTask ? originOf(navigation?.extras.state) : null;
		this.state.from.set(from);
		const same = before?.from === from && before.opened !== null;
		return {
			from,
			opened: from !== null && same ? before.opened : id,
			projectId: isTask ? null : id,
			taskId: isTask ? id : null,
		};
	}

	/**
	 * Once the panel is gone: the focus goes to the link of a sub-task that a filter found, to the row,
	 * or without one to the title of the project.
	 * A person who is somewhere else by then stays there.
	 *
	 * @param rowId - The task whose row it is.
	 * @param taskId - The task that was open.
	 */
	private returnFocus(rowId: string, taskId: string): void {
		const watch = afterEveryRender(
			() => {
				const root = this.host.nativeElement;
				const title = root.querySelector<HTMLElement>('.project-title');
				// The list is not loaded yet.
				if (title === null && this.projectPage()?.missing() !== true) return;
				watch.destroy();
				if (document.activeElement !== document.body) return;
				const link =
					root.querySelector<HTMLElement>(`#task-found-${taskId}`) ??
					root.querySelector<HTMLElement>(`#task-link-${rowId}`);
				(link ?? title)?.focus();
			},
			{ injector: this.injector },
		);
	}
}
