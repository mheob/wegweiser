/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { TPipe } from '#/i18n/t-pipe';
import type { Direction, Named, NamedRows } from '#/projects/named-rows';
import { IconComponent } from '#/ui/icon';

/**
 * One row of `NamedRows`: its name with "Speichern", and the buttons to move and delete it. What is
 * put into it stands beside the buttons.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-named-row',
	styleUrl: './project-settings.css',
	templateUrl: './named-row.html',
})
export class NamedRowComponent {
	public readonly index = input.required<number>();
	/** The id of the text that says why the row cannot be deleted; `null` if it can. */
	public readonly keptBy = input<string | null>(null);
	/** What else there is to know about the row. */
	public readonly note = input<string | null>(null);
	public readonly row = input.required<Named>();
	public readonly rows = input.required<NamedRows<Named>>();

	protected readonly ids = computed(() => {
		const row = this.row();
		const rows = this.rows();
		return {
			delete: rows.elementId('delete', row),
			down: rows.elementId('down', row),
			error: rows.elementId('error', row),
			name: rows.elementId('name', row),
			note: rows.elementId('note', row),
			up: rows.elementId('up', row),
		};
	});

	/** The ids of the texts that describe the field. */
	protected readonly describedBy = computed(() => {
		const { error, note } = this.ids();
		const shown = [
			...(this.note() === null ? [] : [note]),
			...(this.rows().nameProblem(this.row()) === null ? [] : [error]),
		];
		return shown.length === 0 ? null : shown.join(' ');
	});

	protected edit(event: Event): void {
		if (event.target instanceof HTMLInputElement) this.rows().edit(this.row(), event.target.value);
	}

	protected async rename(event: Event): Promise<void> {
		event.preventDefault();
		await this.rows().rename(this.row());
	}

	protected async move(direction: Direction): Promise<void> {
		await this.rows().move(this.row(), this.index(), direction);
	}

	protected askDelete(): void {
		if (this.keptBy() === null) this.rows().askDelete(this.row());
	}
}
