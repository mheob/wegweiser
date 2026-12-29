/* oxlint-disable typescript/prefer-readonly-parameter-types -- the answer types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	linkedSignal,
} from '@angular/core';
import {
	formatBerlinDate,
	type ProjectDetail,
	type ProjectHistoryResponse,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { ProjectsApi } from '#/projects/projects-api';

type History = Readonly<ProjectHistoryResponse> | undefined;

/** The deleted tasks of a project, newest first. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ProblemAlertComponent, TPipe],
	selector: 'app-project-history',
	styleUrl: './project-settings.css',
	templateUrl: './project-history.html',
})
export class ProjectHistoryComponent {
	private readonly api = inject(ProjectsApi);
	private readonly i18n = inject(I18n);
	public readonly project = input.required<ProjectDetail>();

	private readonly resource = this.api.history(computed(() => this.project().id));
	/** The last loaded answer; it stays through a failed load. */
	private readonly loaded = linkedSignal<History, History>({
		computation: (value, previous: { readonly value: History } | undefined) =>
			value ?? previous?.value,
		source: () => (this.resource.hasValue() ? this.resource.value() : undefined),
	});
	protected readonly failed = computed(() => this.resource.error() !== undefined);
	protected readonly entries = computed(() =>
		this.loaded()?.entries.map(({ actor, at, id, taskName }) => ({
			id,
			params: {
				actor: actor.name ?? this.i18n.translate('audit.deletedPerson'),
				date: formatBerlinDate(new Date(at), this.i18n.locale()),
				name: taskName,
			},
		})),
	);

	protected retry(): void {
		this.api.reload();
	}
}
