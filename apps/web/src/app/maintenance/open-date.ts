/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	inject,
	Injector,
	input,
	linkedSignal,
	output,
	viewChild,
} from '@angular/core';
import {
	announceBy,
	type MaintenanceDate,
	type MaintenanceDetail,
	maintenanceAnnouncedSchema,
	type MessageKey,
	type Moment,
	outageStart,
} from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { dateStatus, MaintenanceStatusChipComponent } from '#/maintenance/maintenance-status-chip';
import { outagePeriod } from '#/maintenance/record-texts';
import { formatDue, todayInBerlin } from '#/tasks/due-date';
import { IconComponent } from '#/ui/icon';

type OpenDateAction = 'appointment' | 'done' | 'drop' | 'due' | 'outage';

/** The one open date of an entry: when it is due, what is planned, and how it ends. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, MaintenanceStatusChipComponent, TPipe],
	selector: 'app-open-date',
	styleUrls: ['./entry-field.css', './open-date.css'],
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
	private readonly injector = inject(Injector);

	/** A page may stay open overnight: read again with each load, and when the tick is used. */
	protected readonly today = linkedSignal({
		computation: () => todayInBerlin(new Date()),
		source: () => [this.date(), this.entry()],
	});
	/** The day a person entered, or null while they left the proposed one. */
	private readonly enteredDay = linkedSignal<string, string | null>({
		computation: () => null,
		source: () => this.date().id,
	});
	protected readonly announcedDay = computed(() => this.enteredDay() ?? this.today());
	private readonly attempted = linkedSignal({
		computation: () => false,
		source: () => this.date().id,
	});
	/** A tick was refused: the problem shows until the day is right. */
	protected readonly dayRefused = computed(
		() => this.attempted() && !this.isAnnounceDay(this.announcedDay()),
	);
	private readonly dayField = viewChild<ElementRef<HTMLInputElement>>('day');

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
			outage:
				outage === null
					? null
					: {
							period: outagePeriod(outage, this.i18n.locale(), (key, values) =>
								this.i18n.translate(key, values),
							),
							text: outage.text,
						},
			// As the overview: a date that has passed says so before anything else.
			status: due < this.today() ? ('overdue' as const) : dateStatus(this.entry(), date),
			// Only what can be announced has a tick: an outage, or an appointment for an expected one.
			tick:
				announcedOn !== null ||
				outage !== null ||
				(announceDays !== null && outageStart(date) !== null),
		};
	});

	protected readToday(): void {
		this.today.set(todayInBerlin(new Date()));
	}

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
		this.readToday();
		if (this.date().announcedOn !== null) this.announce.emit(null);
		else if (this.isAnnounceDay(this.announcedDay())) this.announce.emit(this.announcedDay());
		else {
			this.attempted.set(true);
			// To the field once it is marked.
			afterNextRender(
				() => {
					this.dayField()?.nativeElement.focus();
				},
				{ injector: this.injector },
			);
		}
	}

	protected editDay(target: EventTarget | null): void {
		if (target instanceof HTMLInputElement) this.enteredDay.set(target.value);
	}

	/**
	 * @param day - What was entered.
	 * @returns Whether the outage can have been announced on that day.
	 */
	private isAnnounceDay(day: string): boolean {
		return (
			maintenanceAnnouncedSchema.safeParse({ on: day, revision: 1 }).success && day <= this.today()
		);
	}

	private day(value: string): string {
		return formatDue(value, this.i18n.locale());
	}

	private moment({ date, time }: Moment): string {
		const values = { date: this.day(date), time: time ?? '' };
		const key: MessageKey = time === null ? 'maintenance.on' : 'maintenance.at';
		return this.i18n.translate(key, values);
	}
}

export type { OpenDateAction };
export { OpenDateComponent };
