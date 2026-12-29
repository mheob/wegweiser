/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	effect,
	inject,
	input,
	signal,
	untracked,
} from '@angular/core';
import type { ApiErrorCode, ProjectDetail } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { ConfirmDialogComponent } from '#/projects/confirm-dialog';
import { ProjectsApi } from '#/projects/projects-api';
import { projectsProblemText } from '#/projects/projects-problem-text';

/**
 * Archives a project, after a question as that hides it, or restores it. One button does both, so it
 * keeps the focus.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [ConfirmDialogComponent, ProblemAlertComponent, TPipe],
	selector: 'app-archive-settings',
	styleUrl: './project-settings.css',
	templateUrl: './archive-settings.html',
})
export class ArchiveSettingsComponent {
	private readonly api = inject(ProjectsApi);
	private readonly i18n = inject(I18n);
	public readonly project = input.required<ProjectDetail>();

	protected readonly asking = signal(false);
	protected readonly busy = signal(false);
	protected readonly problem = signal<string | null>(null);
	protected readonly status = signal<'archived' | 'restored' | null>(null);

	public constructor() {
		// A message about one state does not stay once the project is in the other.
		let archived: boolean | null = null;
		effect(() => {
			const next = this.project().archived;
			untracked(() => {
				if (archived !== null && archived !== next) {
					this.problem.set(null);
					if (this.status() !== (next ? 'archived' : 'restored')) this.status.set(null);
				}
				archived = next;
			});
		});
	}

	protected async press(): Promise<void> {
		if (this.busy()) return;
		if (this.project().archived) await this.send('restored');
		else this.asking.set(true);
	}

	protected async send(to: 'archived' | 'restored'): Promise<void> {
		if (this.busy()) return;
		const { id } = this.project();
		this.busy.set(true);
		this.problem.set(null);
		this.status.set(null);
		const result = await this.change(id, to);
		this.busy.set(false);
		if (result.ok) this.status.set(to);
		else this.refused(result.error);
	}

	private async change(id: string, to: 'archived' | 'restored'): Promise<ApiResult> {
		return to === 'archived' ? this.api.archive(id) : this.api.restore(id);
	}

	private refused(code: ApiErrorCode): void {
		this.problem.set(projectsProblemText(code, (key, params) => this.i18n.translate(key, params)));
		this.api.reload();
	}
}
