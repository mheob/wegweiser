/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	linkedSignal,
	output,
} from '@angular/core';
import {
	announceBy,
	type MaintenanceDate,
	type MaintenanceDetail,
	type MessageKey,
	type Moment,
	outageStart,
} from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { dateStatus, MaintenanceStatusChipComponent } from '#/maintenance/maintenance-status-chip';
import { formatDue, todayInBerlin } from '#/tasks/due-date';
import { IconComponent } from '#/ui/icon';

type OpenDateAction = 'appointment' | 'done' | 'drop' | 'due' | 'outage';

/** The one open date of an entry: when it is due, what is planned, and how it ends. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, MaintenanceStatusChipComponent, TPipe],
	selector: 'app-open-date',
	styleUrl: './open-date.css',
	templateUrl: './open-date.html',
})
class OpenDateComponent {
	public readonly busy = input(false);
	public readonly date = input.required<MaintenanceDate>();
	public readonly entry = input.required<MaintenanceDetail>();

	public readonly action = output<OpenDateAction>();
	/** The day the outage was announced, or null to take the tick away. */
	public readonly announce = output<string | null>();

	private readonly i18n = inject(I18n);

	protected readonly today = todayInBerlin(new Date());
	protected readonly announcedDay = linkedSignal({
		computation: () => this.today,
		source: () => this.date().id,
	});

	protected readonly view = computed(() => {
		const date = this.date();
		const { announcedOn, appointment, due, originalDue, outage } = date;
		const { announceDays } = this.entry();
		const by = announceBy(date, announceDays);
		return {
			announceBy: by === null ? null : this.day(by),
			announcedOn: announcedOn === null ? null : this.day(announcedOn),
			appointment: appointment === null ? null : this.moment(appointment),
			due: this.day(due),
			original: due === originalDue ? null : this.day(originalDue),
			outage: outage === null ? null : { period: this.period(outage), text: outage.text },
			status: dateStatus(this.entry(), date),
			// Only what can be announced has a tick: an outage, or an appointment for an expected one.
			tick:
				announcedOn !== null ||
				outage !== null ||
				(announceDays !== null && outageStart(date) !== null),
		};
	});

	protected press(action: OpenDateAction): void {
		if (!this.busy()) this.action.emit(action);
	}

	/**
	 * The tick shows what is stored: it changes when the answer is there.
	 *
	 * @param event - The click, or the press of the space key.
	 */
	protected tick(event: Event): void {
		event.preventDefault();
		if (this.busy()) return;
		if (this.date().announcedOn !== null) this.announce.emit(null);
		else if (this.announcedDay() !== '' && this.announcedDay() <= this.today) {
			this.announce.emit(this.announcedDay());
		}
	}

	protected editDay(target: EventTarget | null): void {
		if (target instanceof HTMLInputElement) this.announcedDay.set(target.value);
	}

	private day(value: string): string {
		return formatDue(value, this.i18n.locale());
	}

	private moment({ date, time }: Moment): string {
		const values = { date: this.day(date), time: time ?? '' };
		const key: MessageKey = time === null ? 'maintenance.on' : 'maintenance.at';
		return this.i18n.translate(key, values);
	}

	private period({ from, until }: NonNullable<MaintenanceDate['outage']>): string {
		return until === null
			? this.moment(from)
			: this.i18n.translate('maintenance.open.period', {
					from: this.moment(from),
					until: this.moment(until),
				});
	}
}

export type { OpenDateAction };
export { OpenDateComponent };
