/* oxlint-disable typescript/prefer-readonly-parameter-types -- Angular inputs are mutable types */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { createSectionSchema, type ProjectDetail, type Section } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { TPipe } from '#/i18n/t-pipe';
import { DeleteSectionDialogComponent } from '#/projects/delete-section-dialog';
import { NamedRowComponent } from '#/projects/named-row';
import { NamedRows } from '#/projects/named-rows';
import { ProjectsApi } from '#/projects/projects-api';
import { RowAdderComponent } from '#/projects/row-adder';

/** A section with the number of its tasks. */
interface SectionRow extends Section {
	readonly tasks: number;
}

/** The sections of a project: add, rename, move and delete them. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		DeleteSectionDialogComponent,
		NamedRowComponent,
		ProblemAlertComponent,
		RowAdderComponent,
		TPipe,
	],
	selector: 'app-section-settings',
	styleUrl: './project-settings.css',
	templateUrl: './section-settings.html',
})
export class SectionSettingsComponent {
	private readonly api = inject(ProjectsApi);
	public readonly project = input.required<ProjectDetail>();

	protected readonly rows = new NamedRows<SectionRow>({
		adderId: () => 'section-new',
		archived: () => this.project().archived,
		parse: (name) => createSectionSchema.safeParse({ name }).data?.name,
		prefix: 'section',
		rows: () => {
			const { sections, tasks } = this.project();
			return sections.map(({ id, name }) => ({
				id,
				name,
				tasks: tasks.filter((task) => task.sectionId === id).length,
			}));
		},
		texts: {
			added: 'projects.settings.sectionAdded',
			delete: 'projects.settings.deleteLabel',
			deleted: 'projects.settings.deleted',
			down: 'projects.settings.downLabel',
			name: 'projects.settings.sectionNameOf',
			save: 'projects.settings.saveLabel',
			up: 'projects.settings.upLabel',
		},
		update: async (id, changes) => this.api.updateSection(id, changes),
	});
	/** A project keeps its last section. */
	protected readonly last = computed(() => this.rows.all().length === 1);
	protected readonly targets = computed(() =>
		this.rows.all().filter((row) => row !== this.rows.doomed()),
	);

	protected async add(): Promise<void> {
		const name = this.rows.takeNewName();
		if (name === null) return;
		const { id } = this.project();
		await this.rows.add(name, async () => this.api.createSection(id, name));
	}

	protected async remove(moveTo: string | null): Promise<void> {
		await this.rows.remove(async ({ id }) => this.api.deleteSection(id, moveTo));
	}
}
