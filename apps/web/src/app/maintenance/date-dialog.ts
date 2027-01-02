/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	output,
	signal,
	viewChild,
} from '@angular/core';
import {
	type MaintenanceDate,
	maintenanceAppointmentSchema,
	maintenanceDueSchema,
	type MessageKey,
	type Moment,
} from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { EntryDialogComponent } from '#/maintenance/entry-dialog';
import { TypedDraft } from '#/maintenance/typed-draft';
import { IconComponent } from '#/ui/icon';

/** Which day is asked for: a new due date, the appointment, or the first date of a resumed entry. */
type DateMode = 'appointment' | 'due' | 'resume';

type DatePlan =
	| { readonly mode: 'appointment'; readonly appointment: Moment | null }
	| { readonly mode: 'due'; readonly due: string }
	| { readonly mode: 'resume'; readonly due: string };

const HEADINGS: Readonly<Record<DateMode, MessageKey>> = {
	appointment: 'maintenance.dialog.appointmentTitle',
	due: 'maintenance.dialog.moveTitle',
	resume: 'maintenance.dialog.resumeTitle',
};

const LABELS: Readonly<Record<DateMode, MessageKey>> = {
	appointment: 'maintenance.dialog.appointmentDay',
	due: 'maintenance.dialog.newDue',
	resume: 'maintenance.dialog.next',
};

/** One day, with the time for an appointment. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [EntryDialogComponent, IconComponent, TPipe],
	selector: 'app-date-dialog',
	styleUrls: ['./entry-field.css'],
	templateUrl: './date-dialog.html',
})
class DateDialogComponent {
	public readonly busy = input(false);
	/** The open date; null for an entry that has none. */
	public readonly date = input.required<MaintenanceDate | null>();
	public readonly mode = input.required<DateMode>();
	public readonly problem = input<MessageKey | null>(null);
	/** Whether the entry has weeks: then it goes on with the week of the day. */
	public readonly weekly = input(false);

	public readonly dismissed = output();
	public readonly submitted = output<DatePlan>();

	private readonly i18n = inject(I18n);
	private readonly frame = viewChild.required(EntryDialogComponent);

	/** What the form shows where the person changed nothing. */
	private readonly stored = computed(() => {
		const mode = this.mode();
		const date = this.date();
		if (mode === 'due') return { day: date?.due ?? '', time: '' };
		if (mode === 'resume') return { day: '', time: '' };
		return { day: date?.appointment?.date ?? '', time: date?.appointment?.time ?? '' };
	});
	private readonly typed = new TypedDraft(this.stored);
	protected readonly draft = this.typed.value;
	private readonly attempted = signal(false);
	/** A save was refused: the problem shows until the day is right. */
	protected readonly refused = computed(() => this.attempted() && this.planOf() === null);

	protected readonly heading = computed(() => this.i18n.translate(HEADINGS[this.mode()]));
	protected readonly asksForWeek = computed(() => this.weekly() && this.mode() === 'resume');
	protected readonly label = computed<MessageKey>(() =>
		this.asksForWeek() ? 'maintenance.form.firstWeek' : LABELS[this.mode()],
	);
	protected readonly removeLabel = computed(() =>
		this.mode() === 'appointment' && this.date()?.appointment
			? this.i18n.translate('maintenance.dialog.appointmentRemove')
			: null,
	);
	protected readonly changed = this.typed.changed;

	protected edit(field: 'day' | 'time', target: EventTarget | null): void {
		if (target instanceof HTMLInputElement) {
			this.typed.set(field, target.value);
		}
	}

	protected remove(): void {
		this.submitted.emit({ appointment: null, mode: 'appointment' });
	}

	protected submit(): void {
		const plan = this.planOf();
		this.attempted.set(true);
		if (plan === null) this.frame().focusInvalid();
		else this.submitted.emit(plan);
	}

	/** @returns What was entered, or null for no day that can be saved. */
	private planOf(): DatePlan | null {
		const mode = this.mode();
		const { day, time } = this.draft();
		if (mode !== 'appointment') {
			const parsed = maintenanceDueSchema.safeParse({ due: day, revision: 1 });
			return parsed.success ? { due: parsed.data.due, mode } : null;
		}
		const appointment = { date: day, time: time === '' ? null : time };
		const parsed = maintenanceAppointmentSchema.safeParse({ appointment, revision: 1 });
		return parsed.success ? { appointment, mode } : null;
	}
}

export type { DateMode, DatePlan };
export { DateDialogComponent };
