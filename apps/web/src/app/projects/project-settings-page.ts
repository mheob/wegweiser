/* oxlint-disable typescript/prefer-readonly-parameter-types -- the router and map types are mutable */
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	linkedSignal,
	untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { hasLevel, type ProjectDetail, registerProjectSettingsTexts } from '@wegweiser/shared';
import { map } from 'rxjs';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { TPipe } from '#/i18n/t-pipe';
import { NotFoundPage } from '#/pages/not-found-page';
import { ArchiveSettingsComponent } from '#/projects/archive-settings';
import { FieldSettingsComponent } from '#/projects/field-settings';
import { NameSettingsComponent } from '#/projects/name-settings';
import { ProjectHistoryComponent } from '#/projects/project-history';
import { ProjectsApi } from '#/projects/projects-api';
import { RightsSettingsComponent } from '#/projects/rights-settings';
import { SectionSettingsComponent } from '#/projects/section-settings';
import { IconComponent } from '#/ui/icon';

/** What the API answers for an id that is no project of this person, or no id at all. */
const MISSING: ReadonlySet<number> = new Set([HttpStatusCode.BadRequest, HttpStatusCode.NotFound]);

/** What decides which project the page may show. */
interface Loaded {
	/** The id and the account: what was loaded and typed belongs to both. */
	readonly key: string;
	readonly missing: boolean;
	readonly value: ProjectDetail | undefined;
}

/**
 * The settings of a project: sections and deleted tasks for `delete`, and for `manage` also name,
 * fields, rights and archive. Below `delete` it leads back to the project. The parts are made anew for
 * another project or account, so nothing typed or chosen reaches them, and they are gone with a 404.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		ArchiveSettingsComponent,
		FieldSettingsComponent,
		IconComponent,
		NameSettingsComponent,
		NotFoundPage,
		ProblemAlertComponent,
		ProjectHistoryComponent,
		RightsSettingsComponent,
		RouterLink,
		SectionSettingsComponent,
		TPipe,
	],
	selector: 'app-project-settings-page',
	styleUrl: './project-settings-page.css',
	templateUrl: './project-settings-page.html',
})
export class ProjectSettingsPage {
	private readonly api = inject(ProjectsApi);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);
	private readonly id = toSignal(
		inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id') ?? '')),
		{ requireSync: true },
	);
	private readonly resource = this.api.project(this.id);
	private readonly key = computed(() => `${this.session.me()?.id ?? ''}/${this.id()}`);

	protected readonly missing = computed(() => {
		const error: unknown = this.resource.error();
		return error instanceof HttpErrorResponse && MISSING.has(error.status);
	});
	private readonly project = linkedSignal<Loaded, ProjectDetail | undefined>({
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
	/** The project for those who may set something up, as a list of one to make its parts anew. */
	protected readonly shown = computed(() => {
		const project = this.project();
		return project !== undefined && hasLevel(project.level, 'delete')
			? [{ key: this.key(), manages: hasLevel(project.level, 'manage'), project }]
			: [];
	});
	/** `manage` went away while the page was open. */
	protected readonly lowered = linkedSignal<{ key: string; manages: boolean | undefined }, boolean>(
		{
			computation: ({ key, manages }, previous) => {
				if (manages !== false || previous?.source.key !== key) return false;
				return previous.source.manages === true || previous.value;
			},
			source: () => ({ key: this.key(), manages: this.shown()[0]?.manages }),
		},
	);
	protected readonly outdated = computed(() => !this.resource.hasValue());
	protected readonly failed = computed(() => this.resource.error() !== undefined);

	public constructor() {
		registerProjectSettingsTexts();
		effect(() => {
			const project = this.project();
			if (project === undefined || hasLevel(project.level, 'delete')) return;
			untracked(() => {
				// oxlint-disable-next-line eslint/no-void -- the router reports its own failures
				void this.router.navigate(['/projekte', project.id], { replaceUrl: true });
			});
		});
	}

	protected retry(): void {
		this.api.reload();
	}
}
