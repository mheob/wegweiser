/* oxlint-disable typescript/prefer-readonly-parameter-types -- the router and map types are mutable */
/* oxlint-disable import/max-dependencies -- the page puts the controls, the views and what they share together */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { hasLevel } from '@wegweiser/shared';
import { map } from 'rxjs';

import { isMissing, lastLoaded } from '#/api/last-loaded';
import { SessionStore } from '#/auth/session-store';
import { TPipe } from '#/i18n/t-pipe';
import { NotFoundPage } from '#/pages/not-found-page';
import { ActiveFiltersComponent } from '#/projects/active-filters';
import { LoadProblemComponent } from '#/projects/load-problem';
import { ProjectsApi } from '#/projects/projects-api';
import { ShownTasks } from '#/projects/shown-tasks';
import { TaskBoardComponent } from '#/projects/task-board';
import { TaskListComponent } from '#/projects/task-list';
import { ViewTabsComponent } from '#/projects/view-tabs';
import { TaskActions } from '#/tasks/task-actions';
import { TaskMessagesComponent } from '#/tasks/task-messages';
import { TaskRows } from '#/tasks/task-rows';
import { TaskToolbarComponent } from '#/tasks/task-toolbar';
import { ViewSettings } from '#/tasks/view-settings';
import { IconComponent } from '#/ui/icon';

/**
 * One project with its tasks, as a list or a board. The changes to them live here, so they outlast a
 * change of the view. Without access, or once it is gone, it shows the not-found page and
 * nothing of what was there before. When a load fails otherwise, such as offline, the last loaded
 * state stays, with the problem above it and a way to try again.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		ActiveFiltersComponent,
		IconComponent,
		LoadProblemComponent,
		NotFoundPage,
		RouterLink,
		TaskBoardComponent,
		TaskListComponent,
		TaskMessagesComponent,
		TaskToolbarComponent,
		TPipe,
		ViewTabsComponent,
	],
	providers: [ShownTasks, TaskActions, TaskRows],
	selector: 'app-project-page',
	styleUrl: './project-page.css',
	templateUrl: './project-page.html',
})
export class ProjectPage {
	private readonly actions = inject(TaskActions);
	private readonly api = inject(ProjectsApi);
	private readonly route = inject(ActivatedRoute);
	private readonly session = inject(SessionStore);
	private readonly shownTasks = inject(ShownTasks);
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

	public readonly missing = computed(() => isMissing(this.resource.error()));
	protected readonly project = lastLoaded(this.resource, this.key, this.missing);
	/** The settings are for people with `delete` (sections) and `manage`. */
	protected readonly configurable = computed(() =>
		hasLevel(this.project()?.level ?? null, 'delete'),
	);
	/** The project shown is an earlier load: the newest one failed or is on its way again. */
	protected readonly outdated = computed(() => !this.resource.hasValue());
	protected readonly failed = computed(() => this.resource.error() !== undefined);

	protected readonly view = inject(ViewSettings);

	public constructor() {
		this.actions.attach({
			hidesNew: () => {
				const project = this.project();
				return project !== undefined && this.shownTasks.hidesNew(project);
			},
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
}
