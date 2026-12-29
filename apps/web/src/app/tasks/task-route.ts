/* oxlint-disable typescript/prefer-readonly-parameter-types -- router types are mutable */
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import {
	afterEveryRender,
	ChangeDetectionStrategy,
	Component,
	computed,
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
import type { TaskDetail } from '@wegweiser/shared';
import { filter, map, startWith } from 'rxjs';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { NotFoundPage } from '#/pages/not-found-page';
import { ProjectPage } from '#/projects/project-page';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { TaskPanelComponent } from '#/tasks/task-panel';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TasksApi } from '#/tasks/tasks-api';
import { IconComponent } from '#/ui/icon';

/** What the API answers for an id that is no task of this person, or no id at all. */
const MISSING: ReadonlySet<number> = new Set([HttpStatusCode.BadRequest, HttpStatusCode.NotFound]);

/** What the address names. */
interface Address {
	readonly projectId: string | null;
	readonly taskId: string | null;
}

/** What decides which task may be shown. */
interface Loaded {
	/** The id and the account: what was loaded belongs to both. */
	readonly key: string;
	readonly missing: boolean;
	readonly value: TaskDetail | undefined;
}

/**
 * A project, and the task of the address beside its list above 960 px, alone below. It serves both
 * addresses, so the list stays as it is while a task opens and closes. Closing returns the focus to
 * the row. A task that is gone leads back to its project with a message.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		IconComponent,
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
	private readonly state = inject(TaskRouteState);

	private readonly address = toSignal(
		this.router.events.pipe(
			filter((event) => event instanceof NavigationEnd),
			startWith(null),
			map((): Address => {
				const child = this.route.snapshot.firstChild;
				const id = child?.paramMap.get('id') ?? null;
				const isTask = child?.routeConfig?.path?.startsWith('aufgaben') === true;
				return { projectId: isTask ? null : id, taskId: isTask ? id : null };
			}),
		),
		{ requireSync: true },
	);
	protected readonly taskId = computed(() => this.address().taskId);
	private readonly resource = inject(TasksApi).task(this.taskId);
	private readonly projectPage = viewChild(ProjectPage);

	protected readonly missing = computed(() => {
		const error: unknown = this.resource.error();
		return error instanceof HttpErrorResponse && MISSING.has(error.status);
	});
	/** The loaded task of the address; through a failed load the last one, after a 404 none. */
	protected readonly task = linkedSignal<Loaded, TaskDetail | undefined>({
		computation: ({ key, missing, value }, previous) => {
			const earlier = previous?.source.key === key ? previous.value : undefined;
			return missing ? undefined : (value ?? earlier);
		},
		source: () => ({
			key: `${this.session.me()?.id ?? ''}/${this.taskId() ?? ''}`,
			missing: this.missing(),
			value: this.resource.hasValue() ? this.resource.value() : undefined,
		}),
	});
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
	protected readonly lost = computed(() => {
		const account = this.session.me()?.id;
		const own = this.state.lost().filter((entry) => entry.account === account);
		const hidden = this.projectPage()?.missing() === true;
		return own.map((entry) => {
			const params = {
				field: this.i18n.translate(entry.field),
				name: entry.name,
				reason: projectsProblemText(entry.code, (key, values) => this.i18n.translate(key, values)),
			};
			// Without access, or without the task, only the person's own text is shown, not its name.
			const unnamed = hidden || entry.code === 'not_found';
			return {
				text: this.i18n.translate(unnamed ? 'tasks.panel.unsaved' : 'tasks.panel.lost', params),
				typed: entry.text,
			};
		});
	});

	public constructor() {
		effect(() => {
			const taskId = this.taskId();
			const missing = this.missing();
			const projectId = this.projectId();
			const deleting = this.state.deleting();
			if (taskId === null || !missing || projectId === null || deleting === taskId) return;
			untracked(() => {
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
						this.state.lost.set([]);
					}
					if (task?.id === taskId) row = task.parentId ?? task.id;
					else if (taskId !== open) row ??= taskId;
				} else if (open !== null) {
					this.returnFocus(row ?? open);
					row = null;
				}
				open = taskId;
			});
		});
	}

	protected retry(): void {
		this.projects.reload();
	}

	/**
	 * Once the panel is gone: the focus goes to the row, or without one to the title of the project.
	 * A person who is somewhere else by then stays there.
	 *
	 * @param taskId - The task whose row it is.
	 */
	private returnFocus(taskId: string): void {
		const watch = afterEveryRender(
			() => {
				const root = this.host.nativeElement;
				const title = root.querySelector<HTMLElement>('.project-title');
				// The list is not loaded yet.
				if (title === null && this.projectPage()?.missing() !== true) return;
				watch.destroy();
				if (document.activeElement !== document.body) return;
				(root.querySelector<HTMLElement>(`#task-link-${taskId}`) ?? title)?.focus();
			},
			{ injector: this.injector },
		);
	}
}
