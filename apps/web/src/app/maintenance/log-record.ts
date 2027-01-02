/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import {
	addYears,
	formatBerlinDate,
	MAINTENANCE_RETENTION_YEARS,
	type MaintenanceDate,
	type MaintenanceDetail,
	type MessageKey,
} from '@wegweiser/shared';

import { FileList } from '#/files/file-list';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { dateStatus, MaintenanceStatusChipComponent } from '#/maintenance/maintenance-status-chip';
import { outagePeriod, RESULT_KEYS } from '#/maintenance/record-texts';
import { formatDue } from '#/tasks/due-date';
import { IconComponent } from '#/ui/icon';

type RecordAction = 'correct' | 'reopen' | 'report';

/**
 * @param doneOn - The day it was done, if it was.
 * @param originalDue - The day that counts, however often the date was moved.
 * @returns Whether it was in time, or null for a date that was not done.
 */
function punctuality(doneOn: string | null, originalDue: string): MessageKey | null {
	if (doneOn === null) return null;
	return doneOn > originalDue ? 'maintenance.record.late' : 'maintenance.record.onTime';
}

/** One closed date of the log. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [FileList, IconComponent, MaintenanceStatusChipComponent, TPipe],
	selector: 'app-log-record',
	styleUrl: './log-record.css',
	templateUrl: './log-record.html',
})
class LogRecordComponent {
	public readonly busy = input(false);
	/** Whether it is only shown, without its actions. */
	public readonly closed = input(false);
	public readonly date = input.required<MaintenanceDate>();
	public readonly entry = input.required<MaintenanceDetail>();
	/** Whether this closing can be taken back right now. */
	public readonly reopenable = input(false);

	public readonly action = output<RecordAction>();

	private readonly i18n = inject(I18n);

	protected readonly view = computed(() => {
		const date = this.date();
		const { announcedOn, doneOn, originalDue, outage, participants, result, state } = date;
		const { reportExpected } = this.entry();
		return {
			announcedOn: announcedOn === null ? null : this.day(announcedOn),
			done: state === 'done',
			doneOn: doneOn === null ? null : this.day(doneOn),
			due: this.day(originalDue),
			// The names go with the files, when the period is over.
			namesUntil: participants === null || doneOn === null ? null : this.until(doneOn),
			outage:
				outage === null
					? null
					: {
							period: outagePeriod(outage, this.i18n.locale(), (key, values) =>
								this.i18n.translate(key, values),
							),
							text: outage.text,
						},
			owner: { id: date.id, kind: 'maintenance' as const },
			punctual: punctuality(doneOn, originalDue),
			result: result === null ? null : RESULT_KEYS[result],
			status: dateStatus(this.entry(), date),
			unseen: state === 'done' && reportExpected && date.reportSeenAt === null,
		};
	});

	protected press(action: RecordAction): void {
		if (!this.busy()) this.action.emit(action);
	}

	private day(value: string): string {
		return formatDue(value, this.i18n.locale());
	}

	private until(doneOn: string): string {
		const end = addYears(new Date(`${doneOn}T12:00:00Z`), MAINTENANCE_RETENTION_YEARS);
		return formatBerlinDate(end, this.i18n.locale());
	}
}

export type { RecordAction };
export { LogRecordComponent };
