/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	linkedSignal,
	output,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import type { MessageKey, Outage } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { EntryDialogComponent } from '#/maintenance/entry-dialog';
import {
	checkOutage,
	type OutageDraft,
	outageDraftOf,
	type OutageField,
} from '#/maintenance/plan-draft';
import { IconComponent } from '#/ui/icon';

/** From when to when something is out of service, and what. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [EntryDialogComponent, IconComponent, TPipe],
	selector: 'app-outage-form',
	styleUrls: ['./entry-field.css'],
	templateUrl: './outage-form.html',
})
class OutageFormComponent {
	public readonly busy = input(false);
	public readonly outage = input.required<Outage | null>();
	public readonly problem = input<MessageKey | null>(null);

	public readonly dismissed = output();
	/** The outage to store; null takes it away. */
	public readonly submitted = output<Outage | null>();

	private readonly i18n = inject(I18n);
	private readonly frame = viewChild.required(EntryDialogComponent);

	/** Whether there was an outage as the form opened. */
	private readonly base = linkedSignal<boolean, OutageDraft>({
		computation: () => outageDraftOf(untracked(this.outage)),
		source: () => true,
	});
	protected readonly draft = linkedSignal(() => this.base());
	private readonly refused = signal(false);

	protected readonly problems = computed<ReadonlyMap<OutageField, string>>(() => {
		if (!this.refused()) return new Map();
		return new Map(
			[...checkOutage(this.draft()).problems].map(([field, { key, params }]) => [
				field,
				this.i18n.translate(key, params),
			]),
		);
	});
	protected readonly changed = computed(
		() => JSON.stringify(this.draft()) !== JSON.stringify(this.base()),
	);
	protected readonly removeLabel = computed(() =>
		this.base().from === '' ? null : this.i18n.translate('maintenance.dialog.outageRemove'),
	);

	protected edit(field: keyof OutageDraft, target: EventTarget | null): void {
		if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
			this.draft.update((draft) => ({ ...draft, [field]: target.value }));
		}
	}

	protected submit(): void {
		const { outage } = checkOutage(this.draft());
		this.refused.set(outage === null);
		if (outage === null) this.frame().focusInvalid();
		else this.submitted.emit(outage);
	}
}

export { OutageFormComponent };
