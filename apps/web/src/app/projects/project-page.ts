/* oxlint-disable typescript/prefer-readonly-parameter-types -- the router and map types are mutable */
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { NotFoundPage } from '#/pages/not-found-page';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { TaskListComponent } from '#/projects/task-list';
import { IconComponent } from '#/ui/icon';

/** What the API answers for an id that is no project of this person, or no id at all. */
const MISSING: ReadonlySet<number> = new Set([HttpStatusCode.BadRequest, HttpStatusCode.NotFound]);

/**
 * One project with its tasks. Without access, or once it is gone, it shows the not-found page and
 * nothing of what was there before.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, NotFoundPage, ProblemAlertComponent, TaskListComponent, TPipe],
	selector: 'app-project-page',
	styleUrl: './project-page.css',
	templateUrl: './project-page.html',
})
export class ProjectPage {
	private readonly i18n = inject(I18n);
	private readonly route = inject(ActivatedRoute);
	private readonly id = toSignal(
		this.route.paramMap.pipe(map((params) => params.get('id') ?? '')),
		{
			requireSync: true,
		},
	);
	private readonly resource = inject(ProjectsApi).project(this.id);

	protected readonly project = computed(() =>
		this.resource.hasValue() ? this.resource.value() : undefined,
	);
	protected readonly missing = computed(() => {
		const error: unknown = this.resource.error();
		return error instanceof HttpErrorResponse && MISSING.has(error.status);
	});
	protected readonly problem = computed(() =>
		this.resource.error() === undefined
			? null
			: projectsProblemText('request_failed', (key, params) => this.i18n.translate(key, params)),
	);
}
