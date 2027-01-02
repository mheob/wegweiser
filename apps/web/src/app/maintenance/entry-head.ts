/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { formatBerlinDate, type MaintenanceDetail, type Translator } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { intervalText, KIND_KEYS, performerText } from '#/maintenance/interval-text';
import { RichTextViewComponent } from '#/rich-text/rich-text-view';
import { IconComponent } from '#/ui/icon';

type HeadAction = 'delete' | 'edit' | 'end' | 'resume';

/** The top of the page of an entry: its name, what can be done with it, its fields and note. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, RichTextViewComponent, TPipe],
	selector: 'app-entry-head',
	styleUrl: './entry-head.css',
	templateUrl: './entry-head.html',
})
class EntryHeadComponent {
	public readonly busy = input(false);
	public readonly entry = input.required<MaintenanceDetail>();

	public readonly action = output<HeadAction>();

	private readonly i18n = inject(I18n);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	protected readonly view = computed(() => {
		const entry = this.entry();
		const { announceDays, endedAt, interval, kind, reportExpected, responsible } = entry;
		return {
			announceDays,
			endedOn: endedAt === null ? null : formatBerlinDate(new Date(endedAt), this.i18n.locale()),
			interval: intervalText(interval, this.translator),
			kind: KIND_KEYS[kind],
			performer: performerText(entry, this.translator),
			report: reportExpected
				? ('maintenance.detail.reportYes' as const)
				: ('maintenance.detail.reportNo' as const),
			responsible: responsible
				.map(({ name }) => name ?? this.i18n.translate('audit.deletedPerson'))
				.join(', '),
		};
	});
	/** An entry with a log can only be ended. */
	protected readonly deletable = computed(() =>
		this.entry().dates.every(({ state }) => state === 'open'),
	);

	protected press(action: HeadAction): void {
		if (!this.busy()) this.action.emit(action);
	}
}

export type { HeadAction };
export { EntryHeadComponent };
