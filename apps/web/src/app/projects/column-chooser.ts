/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { ProjectDetail } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import { ProjectViewSettings, shownColumns } from '#/tasks/project-view-settings';

/** Which fields of a project are columns of its list. Each tick applies at once. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-column-chooser',
	styleUrl: './column-chooser.css',
	templateUrl: './column-chooser.html',
})
export class ColumnChooserComponent {
	public readonly project = input.required<ProjectDetail>();

	private readonly settings = inject(ProjectViewSettings);
	private readonly shown = computed(() => {
		const { fields, id } = this.project();
		return shownColumns(this.settings.of(id), fields).map((field) => field.id);
	});
	protected readonly choices = computed(() => {
		const shown = new Set(this.shown());
		return this.project().fields.map(({ id, name }) => ({ checked: shown.has(id), id, name }));
	});

	protected choose(fieldId: string, box: EventTarget | null): void {
		if (!(box instanceof HTMLInputElement)) return;
		const { id: projectId } = this.project();
		// Also those of fields that are missing now: an amount comes back with the right to see it.
		const chosen = this.settings.of(projectId).columns ?? this.shown();
		const others = chosen.filter((id) => id !== fieldId);
		this.settings.change(projectId, {
			columns: box.checked ? [...others, fieldId] : others,
		});
	}
}
