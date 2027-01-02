/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	inject,
	Injector,
	signal,
	viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ApiErrorCode, CreateProjectRequest, Translator } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { CreateProjectDialogComponent } from '#/projects/create-project-dialog';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';
import { IconComponent } from '#/ui/icon';

/**
 * The projects the person may see, each with its open tasks, and the creation of a project for those
 * who may.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [CreateProjectDialogComponent, IconComponent, ProblemAlertComponent, RouterLink, TPipe],
	selector: 'app-projects-page',
	styleUrl: './projects-page.css',
	templateUrl: './projects-page.html',
})
export class ProjectsPage {
	private readonly api = inject(ProjectsApi);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly session = inject(SessionStore);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	private readonly statusRegion = viewChild.required<ElementRef<HTMLElement>>('statusRegion');
	/** The refusal as a code, so the text follows a change of the language. */
	private readonly problemCode = signal<ApiErrorCode | null>(null);

	protected readonly busy = signal(false);
	protected readonly creating = signal(false);
	/** The name of the project created last. */
	protected readonly createdName = signal<string | null>(null);
	protected readonly canCreate = computed(() => this.session.can('projects.create'));
	/** The tab bar has no room for the providers and the maintenance: this page links to them. */
	protected readonly canSeeProviders = computed(() => this.session.can('providers.manage'));
	protected readonly canSeeMaintenance = computed(() => this.session.can('maintenance.manage'));
	protected readonly dialogProblem = computed(() => {
		const code = this.problemCode();
		return code === null ? null : projectsProblemText(code, this.translator);
	});
	protected readonly listProblem = computed(() =>
		this.api.projects.error() === undefined
			? null
			: projectsProblemText('request_failed', this.translator),
	);
	protected readonly loading = computed(
		() => !this.api.projects.hasValue() && this.api.projects.error() === undefined,
	);
	protected readonly projects = computed(() =>
		this.api.projects.hasValue() ? this.api.projects.value().projects : [],
	);

	public constructor() {
		// The list may be from an earlier visit: counts and rights change in the meantime.
		this.api.projects.reload();
	}

	protected openDialog(): void {
		this.problemCode.set(null);
		this.createdName.set(null);
		this.creating.set(true);
	}

	protected async create(input: CreateProjectRequest): Promise<void> {
		if (this.busy()) return;
		this.busy.set(true);
		this.problemCode.set(null);
		try {
			const result = await this.api.create(input);
			if (!result.ok) {
				this.problemCode.set(result.error);
				return;
			}
			this.showCreated(input.name);
		} finally {
			this.busy.set(false);
		}
	}

	private showCreated(name: string): void {
		this.creating.set(false);
		this.createdName.set(name);
		// The dialog goes away with its focus: the message takes it.
		afterNextRender(
			() => {
				this.statusRegion().nativeElement.focus();
			},
			{ injector: this.injector },
		);
	}
}
