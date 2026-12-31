import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { type ProjectField, type ProjectFieldOption, updateFieldSchema } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { FieldsApi } from '#/fields/fields-api';
import { TPipe } from '#/i18n/t-pipe';
import { DeleteFieldDialogComponent } from '#/projects/delete-field-dialog';
import { NamedRowComponent } from '#/projects/named-row';
import { NamedRows } from '#/projects/named-rows';
import { RowAdderComponent } from '#/projects/row-adder';

/** The options of a choice field: add, rename, move and delete them. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		DeleteFieldDialogComponent,
		NamedRowComponent,
		ProblemAlertComponent,
		RowAdderComponent,
		TPipe,
	],
	selector: 'app-field-options',
	styleUrl: './project-settings.css',
	templateUrl: './field-options.html',
})
export class FieldOptionsComponent {
	private readonly api = inject(FieldsApi);
	public readonly archived = input(false);
	public readonly field = input.required<ProjectField>();

	protected readonly rows = new NamedRows<ProjectFieldOption>({
		adderId: () => `option-new-${this.field().id}`,
		archived: () => this.archived(),
		parse: (name) => updateFieldSchema.safeParse({ name }).data?.name,
		prefix: 'option',
		rows: () => this.field().options,
		texts: {
			added: 'projects.options.added',
			delete: 'projects.options.deleteLabel',
			deleted: 'projects.options.deleted',
			down: 'projects.options.downLabel',
			name: 'projects.options.nameOf',
			save: 'projects.options.saveLabel',
			up: 'projects.options.upLabel',
		},
		update: async (id, changes) => this.api.updateOption(id, changes),
	});

	protected async add(): Promise<void> {
		const name = this.rows.takeNewName();
		if (name === null) return;
		const { id } = this.field();
		await this.rows.add(name, async () => this.api.createOption(id, name));
	}

	protected async remove(): Promise<void> {
		await this.rows.remove(async ({ id, used }) => this.api.removeOption(id, used));
	}
}
