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
	viewChild,
} from '@angular/core';
import {
	EXECUTION_RESULTS,
	type MaintenanceDate,
	type MaintenanceDetail,
	type MessageKey,
	type MessageParams,
} from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import {
	checkClose,
	type CloseBody,
	type CloseDraft,
	closeDraftOf,
	type CloseField,
	type CloseMode,
	continuationOf,
	isExpiredExecution,
} from '#/maintenance/close-draft';
import { EntryDialogComponent } from '#/maintenance/entry-dialog';
import { RESULT_KEYS } from '#/maintenance/record-texts';
import { TypedDraft } from '#/maintenance/typed-draft';
import { formatDue, todayInBerlin } from '#/tasks/due-date';
import { IconComponent } from '#/ui/icon';

type TextField = 'doneOn' | 'due' | 'next' | 'note' | 'participants' | 'reason';

const HEADINGS: Readonly<Record<CloseMode, MessageKey>> = {
	correct: 'maintenance.dialog.correct',
	done: 'maintenance.dialog.done',
	drop: 'maintenance.dialog.drop',
	past: 'maintenance.dialog.past',
};

/**
 * One execution as a person records, drops, adds or corrects it. It holds the typed values itself;
 * the entry only says what the next date and the report are.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [EntryDialogComponent, IconComponent, TPipe],
	selector: 'app-close-dialog',
	styleUrls: ['./entry-field.css'],
	templateUrl: './close-dialog.html',
})
class CloseDialogComponent {
	public readonly busy = input(false);
	/** The date that is closed or corrected; null for an earlier execution. */
	public readonly date = input.required<MaintenanceDate | null>();
	public readonly entry = input.required<MaintenanceDetail>();
	public readonly mode = input.required<CloseMode>();
	public readonly problem = input<MessageKey | null>(null);

	public readonly dismissed = output();
	public readonly submitted = output<CloseBody>();

	private readonly i18n = inject(I18n);
	private readonly frame = viewChild.required(EntryDialogComponent);

	protected readonly today = todayInBerlin(new Date());
	protected readonly results = EXECUTION_RESULTS.map((value) => ({
		key: RESULT_KEYS[value],
		value,
	}));

	/** What the form shows where the person changed nothing. */
	private readonly stored = linkedSignal<
		{ mode: CloseMode; date: MaintenanceDate | null },
		CloseDraft
	>({
		// A record that was taken back meanwhile is empty: the form keeps the last one.
		computation: ({ date, mode }, previous) =>
			previous !== undefined && mode === 'correct' && date?.state !== 'done'
				? previous.value
				: closeDraftOf(mode, date, this.today),
		source: () => ({ date: this.date(), mode: this.mode() }),
	});
	private readonly typed = new TypedDraft(this.stored);
	protected readonly draft = this.typed.value;
	/** A save was refused: the problems show until the fields are right. */
	private readonly refused = signal(false);

	private readonly checked = computed(() =>
		checkClose(this.mode(), this.draft(), {
			date: this.date(),
			entry: this.entry(),
			today: this.today,
		}),
	);
	protected readonly problems = computed<ReadonlyMap<CloseField, string>>(() => {
		if (!this.refused()) return new Map();
		return new Map(
			[...this.checked().problems].map(([field, { key, params }]) => [
				field,
				this.i18n.translate(key, this.asRead(params)),
			]),
		);
	});
	protected readonly changed = this.typed.changed;

	protected readonly heading = computed(() => this.i18n.translate(HEADINGS[this.mode()]));
	protected readonly submitLabel = computed(() =>
		this.i18n.translate(
			this.mode() === 'done' || this.mode() === 'drop'
				? HEADINGS[this.mode()]
				: 'maintenance.dialog.save',
		),
	);
	protected readonly isExecution = computed(() => this.mode() !== 'drop');
	protected readonly closes = computed(() => this.mode() === 'done' || this.mode() === 'drop');
	private readonly continuation = computed(() => {
		const date = this.date();
		const closedOn = this.mode() === 'drop' ? this.today : this.draft().doneOn;
		return this.closes() && date !== null
			? continuationOf({ entry: this.entry(), today: this.today }, date, closedOn)
			: null;
	});
	protected readonly repeats = computed(
		() => this.closes() && this.entry().interval.unit !== 'once',
	);
	/** What the person entered, else what the rhythm says for the chosen day. */
	protected readonly next = computed(() => this.draft().next ?? this.continuation()?.next ?? '');
	protected readonly skipped = computed(() => {
		const dates = this.continuation()?.skipped ?? [];
		return dates.map((day) => formatDue(day, this.i18n.locale())).join(', ');
	});
	protected readonly expired = computed(
		() => this.isExecution() && isExpiredExecution(this.draft().doneOn, this.today),
	);

	/**
	 * Writes the day of a problem as people read it.
	 *
	 * @param params - The values of the problem.
	 * @returns The same with the day written out.
	 */
	private asRead(params: MessageParams | undefined): MessageParams | undefined {
		const day = params?.['date'];
		return typeof day === 'string' ? { date: formatDue(day, this.i18n.locale()) } : params;
	}

	protected edit(field: TextField, target: EventTarget | null): void {
		if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
			this.typed.set(field, target.value);
		}
	}

	protected chooseResult(value: CloseDraft['result']): void {
		this.typed.set('result', value);
	}

	protected seeReport(target: EventTarget | null): void {
		if (target instanceof HTMLInputElement) this.typed.set('reportSeen', target.checked);
	}

	protected submit(): void {
		const { body } = this.checked();
		this.refused.set(body === null);
		if (body === null) this.frame().focusInvalid();
		else this.submitted.emit(body);
	}
}

export { CloseDialogComponent };
