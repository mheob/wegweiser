/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { formatBerlinDateTime, type MaintenanceEvent, type Translator } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { eventText } from '#/maintenance/history-text';

/** Who changed what and when. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-maintenance-history',
	styleUrl: './maintenance-history.css',
	templateUrl: './maintenance-history.html',
})
class MaintenanceHistoryComponent {
	public readonly events = input.required<readonly MaintenanceEvent[]>();

	private readonly i18n = inject(I18n);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	protected readonly lines = computed(() => {
		const locale = this.i18n.locale();
		return this.events().map((event) => ({
			id: event.id,
			text: this.i18n.translate('maintenance.history.line', {
				what: eventText(event, this.translator, locale),
				when: formatBerlinDateTime(new Date(event.occurredAt), locale),
				who: event.actor.name ?? this.i18n.translate('audit.deletedPerson'),
			}),
		}));
	});
}

export { MaintenanceHistoryComponent };
