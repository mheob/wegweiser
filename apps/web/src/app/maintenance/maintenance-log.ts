/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { MaintenanceDate, MaintenanceDetail } from '@wegweiser/shared';

import { InfoHint } from '#/help/info-hint';
import { TPipe } from '#/i18n/t-pipe';
import { LogRecordComponent, type RecordAction } from '#/maintenance/log-record';
import { IconComponent } from '#/ui/icon';

interface RecordRequest {
	readonly action: RecordAction;
	readonly date: MaintenanceDate;
}

/** The closed dates of an entry, newest first, and the way to add one from before. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, InfoHint, LogRecordComponent, TPipe],
	selector: 'app-maintenance-log',
	styleUrl: './maintenance-log.css',
	templateUrl: './maintenance-log.html',
})
class MaintenanceLogComponent {
	public readonly busy = input(false);
	public readonly entry = input.required<MaintenanceDetail>();

	public readonly past = output();
	public readonly action = output<RecordRequest>();

	/** The answer holds them newest first. */
	protected readonly records = computed(() =>
		this.entry().dates.filter(({ state }) => state !== 'open'),
	);

	/** A weekly entry has single dates only from before; they are shown and not changed. */
	protected readonly closed = computed(() => this.entry().weekly !== null);

	protected add(): void {
		if (!this.busy()) this.past.emit();
	}
}

export type { RecordRequest };
export { MaintenanceLogComponent };
