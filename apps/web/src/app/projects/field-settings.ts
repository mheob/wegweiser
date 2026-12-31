/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	linkedSignal,
	signal,
	viewChild,
	viewChildren,
} from '@angular/core';
import {
	FIELD_TYPES,
	type FieldType,
	type MessageKey,
	type ProjectDetail,
	type ProjectField,
	updateFieldSchema,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { FieldsApi } from '#/fields/fields-api';
import { InfoHint } from '#/help/info-hint';
import { TPipe } from '#/i18n/t-pipe';
import { DeleteFieldDialogComponent } from '#/projects/delete-field-dialog';
import { FieldOptionsComponent } from '#/projects/field-options';
import { NamedRowComponent } from '#/projects/named-row';
import { NamedRows } from '#/projects/named-rows';
import { ProjectsApi } from '#/projects/projects-api';
import { RowAdderComponent } from '#/projects/row-adder';
import { IconComponent } from '#/ui/icon';

const TYPE_LABELS: Readonly<Record<FieldType, MessageKey>> = {
	amount: 'projects.fieldType.amount',
	choice: 'projects.fieldType.choice',
	date: 'projects.fieldType.date',
	number: 'projects.fieldType.number',
	person: 'projects.fieldType.person',
	provider: 'projects.fieldType.provider',
	text: 'projects.fieldType.text',
};

/**
 * The fields of a project, for people with `manage`: add, rename, move and delete them, and the
 * options of a choice. The type is chosen when a field is added; nothing is preselected, as it can
 * never be changed. Without the right to see amounts, an amount field cannot be deleted.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		DeleteFieldDialogComponent,
		FieldOptionsComponent,
		IconComponent,
		InfoHint,
		NamedRowComponent,
		ProblemAlertComponent,
		RowAdderComponent,
		TPipe,
	],
	selector: 'app-field-settings',
	styleUrl: './project-settings.css',
	templateUrl: './field-settings.html',
})
export class FieldSettingsComponent {
	private readonly api = inject(FieldsApi);
	private readonly projects = inject(ProjectsApi);
	public readonly project = input.required<ProjectDetail>();

	private readonly resource = this.api.fields(computed(() => this.project().id));
	/** The last loaded fields; they stay through a failed load. */
	protected readonly fields = linkedSignal<
		readonly ProjectField[] | undefined,
		readonly ProjectField[] | undefined
	>({
		computation: (value, previous) => value ?? previous?.value,
		source: () => (this.resource.hasValue() ? this.resource.value().fields : undefined),
	});
	protected readonly failed = computed(() => this.resource.error() !== undefined);

	protected readonly rows = new NamedRows<ProjectField>({
		adderId: () => 'field-new',
		archived: () => this.project().archived,
		engaged: (id) => this.options().some((list) => list.field().id === id && list.rows.engaged()),
		latest: async (id) => {
			const fields = await this.api.latest(this.project().id);
			return fields.ok
				? { ok: true, value: fields.value.find((field) => field.id === id) }
				: fields;
		},
		parse: (name) => updateFieldSchema.safeParse({ name }).data?.name,
		prefix: 'field',
		rows: () => this.fields() ?? [],
		texts: {
			added: 'projects.fields.added',
			delete: 'projects.fields.deleteLabel',
			deleted: 'projects.fields.deleted',
			down: 'projects.fields.downLabel',
			name: 'projects.fields.nameOf',
			save: 'projects.fields.saveLabel',
			up: 'projects.fields.upLabel',
		},
		update: async (id, changes) => this.api.update(id, changes),
	});

	private readonly options = viewChildren(FieldOptionsComponent);
	/** The number the dialog says. That the right to know it went away counts at once. */
	protected readonly used = computed(() =>
		this.rows.doomed()?.used === null ? null : (this.rows.told()?.used ?? null),
	);

	protected readonly types = FIELD_TYPES;
	protected readonly typeLabels = TYPE_LABELS;
	protected readonly newType = signal<FieldType | null>(null);
	protected readonly typeMissing = signal(false);
	private readonly typeField = viewChild<ElementRef<HTMLSelectElement>>('type');

	protected pickType(event: Event): void {
		if (!(event.target instanceof HTMLSelectElement)) return;
		const { value } = event.target;
		this.newType.set(FIELD_TYPES.find((type) => type === value) ?? null);
		this.typeMissing.set(false);
	}

	protected async add(): Promise<void> {
		if (this.rows.archived() || this.rows.adding()) return;
		const name = this.rows.takeNewName();
		const type = this.newType();
		this.typeMissing.set(type === null);
		if (name === null || type === null) {
			this.focusFirstWrong(name);
			return;
		}
		const { id } = this.project();
		await this.rows.add(name, async () => {
			const result = await this.api.create(id, { name, type });
			// The next field needs a choice of its own.
			if (result.ok && this.newType() === type) this.newType.set(null);
			return result;
		});
	}

	private focusFirstWrong(name: string | null): void {
		if (name === null) this.rows.focusAdder();
		else this.typeField()?.nativeElement.focus();
	}

	protected async remove(): Promise<void> {
		await this.rows.remove(async ({ id, used }) => this.api.remove(id, used));
	}

	protected retry(): void {
		this.projects.reload();
	}
}
