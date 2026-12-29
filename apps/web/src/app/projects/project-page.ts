/* oxlint-disable typescript/prefer-readonly-parameter-types -- the router and map types are mutable */
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import {
	afterEveryRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	type ElementRef,
	inject,
	Injector,
	input,
	linkedSignal,
	untracked,
	viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { hasLevel, type ProjectDetail } from '@wegweiser/shared';
import { map } from 'rxjs';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { NotFoundPage } from '#/pages/not-found-page';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { TaskBoardComponent } from '#/projects/task-board';
import { TaskListComponent } from '#/projects/task-list';
import { ViewTabsComponent } from '#/projects/view-tabs';
import { TaskActions } from '#/tasks/task-actions';
import { TaskToolbarComponent } from '#/tasks/task-toolbar';
import { ViewSettings } from '#/tasks/view-settings';
import { IconComponent } from '#/ui/icon';

/** What the API answers for an id that is no project of this person, or no id at all. */
const MISSING: ReadonlySet<number> = new Set([HttpStatusCode.BadRequest, HttpStatusCode.NotFound]);

/** What decides which project the page may show. */
interface Loaded {
	/** The id and the account: what was loaded belongs to both. */
	readonly key: string;
	readonly missing: boolean;
	readonly value: ProjectDetail | undefined;
}

/**
 * One project with its tasks, as a list or a board. The changes to them live here, so they outlast a
 * change of the view. Without access, or once it is gone, it shows the not-found page and
 * nothing of what was there before. When a load fails otherwise, such as offline, the last loaded
 * state stays, with the problem above it and a way to try again.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		IconComponent,
		NotFoundPage,
		ProblemAlertComponent,
		RouterLink,
		TaskBoardComponent,
		TaskListComponent,
		TaskToolbarComponent,
		TPipe,
		ViewTabsComponent,
	],
	providers: [TaskActions],
	selector: 'app-project-page',
	styleUrl: './project-page.css',
	templateUrl: './project-page.html',
})
export class ProjectPage {
	private readonly actions = inject(TaskActions);
	private readonly api = inject(ProjectsApi);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly route = inject(ActivatedRoute);
	private readonly session = inject(SessionStore);
	/** The project to show, where the address does not name it, as beside an open task. */
	public readonly projectId = input<string>();
	private readonly routeId = toSignal(
		this.route.paramMap.pipe(map((params) => params.get('id') ?? '')),
		{ requireSync: true },
	);
	private readonly id = computed(() => this.projectId() ?? this.routeId());
	/** What is shown belongs to the account and the project. */
	private readonly key = computed(() => `${this.session.me()?.id ?? ''}/${this.id()}`);
	private readonly resource = this.api.project(this.id);
	private readonly title = viewChild<ElementRef<HTMLElement>>('title');

	public readonly missing = computed(() => {
		const error: unknown = this.resource.error();
		return error instanceof HttpErrorResponse && MISSING.has(error.status);
	});
	protected readonly project = linkedSignal<Loaded, ProjectDetail | undefined>({
		computation: ({ key, missing, value }, previous) => {
			const earlier = previous?.source.key === key ? previous.value : undefined;
			return missing ? undefined : (value ?? earlier);
		},
		source: () => ({
			key: this.key(),
			missing: this.missing(),
			value: this.resource.hasValue() ? this.resource.value() : undefined,
		}),
	});
	/** The settings are for people with `delete` (sections) and `manage`. */
	protected readonly configurable = computed(() =>
		hasLevel(this.project()?.level ?? null, 'delete'),
	);
	/** The project shown is an earlier load: the newest one failed or is on its way again. */
	protected readonly outdated = computed(() => !this.resource.hasValue());
	protected readonly problem = computed(() =>
		this.resource.error() === undefined
			? null
			: projectsProblemText('request_failed', (key, params) => this.i18n.translate(key, params)),
	);

	protected readonly view = inject(ViewSettings);
	protected readonly notice = this.actions.notice;
	protected readonly problems = this.actions.problems;

	public constructor() {
		this.actions.attach({
			projectId: () => this.id(),
			// Not while the person types a new task: the alert is announced all the same.
			takesFocus: () => document.activeElement?.id.startsWith('task-new-') !== true,
		});
		effect(() => {
			this.key();
			untracked(() => {
				this.actions.reset();
			});
		});
		effect(() => {
			const project = this.project();
			if (project !== undefined) this.actions.see(project.tasks);
		});
	}

	/**
	 * Loads again. The button goes away with a success, so the title takes its focus then.
	 *
	 * @param button - The pressed button.
	 */
	protected retry(button: HTMLButtonElement): void {
		this.api.reload();
		const watch = afterEveryRender(
			() => {
				if (button.isConnected) return;
				watch.destroy();
				if (document.activeElement === document.body) this.title()?.nativeElement.focus();
			},
			{ injector: this.injector },
		);
	}
}
