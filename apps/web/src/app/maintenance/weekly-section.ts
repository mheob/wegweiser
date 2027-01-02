/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	linkedSignal,
	output,
	signal,
} from '@angular/core';
import {
	formatBerlinDate,
	isoWeekOf,
	type MaintenanceDetail,
	type MessageKey,
	type Translator,
	type WeekMark,
	yearSummary,
} from '@wegweiser/shared';

import { FileList } from '#/files/file-list';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { RESULT_KEYS } from '#/maintenance/record-texts';
import { logOf, useOf, type WeekUse, yearsOf } from '#/maintenance/week-choice';
import { WeekStripComponent } from '#/maintenance/week-strip';
import { summaryText, weeksText } from '#/maintenance/weeks-text';
import { todayInBerlin } from '#/tasks/due-date';
import { IconComponent } from '#/ui/icon';

type WeeksAction = 'confirm' | 'drop' | 'reset';

interface WeeksRequest {
	readonly action: WeeksAction;
	/** The Mondays of the weeks, oldest first. */
	readonly weeks: readonly string[];
}

const NEEDS: Readonly<Record<WeeksAction, WeekUse>> = {
	confirm: 'enter',
	drop: 'enter',
	reset: 'takeBack',
};

const HINTS: Readonly<Record<WeekUse, MessageKey>> = {
	enter: 'maintenance.weeks.chooseOpen',
	takeBack: 'maintenance.weeks.chooseMarked',
};

/** What can be done with each chosen week, by its Monday. */
type Choice = ReadonlyMap<string, WeekUse>;

/**
 * The weeks of a weekly entry, one year at a time: how they stand, what can be done with the chosen
 * ones, and below it the confirmations with their files and the dropped weeks.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [FileList, IconComponent, TPipe, WeekStripComponent],
	selector: 'app-weekly-section',
	styleUrl: './weekly-section.css',
	templateUrl: './weekly-section.html',
})
class WeeklySectionComponent {
	public readonly busy = input(false);
	public readonly entry = input.required<MaintenanceDetail>();

	public readonly action = output<WeeksRequest>();

	private readonly i18n = inject(I18n);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	protected readonly log = computed(() => logOf(this.entry()));
	/** Read anew with each state of the entry: the page may stay open overnight. */
	protected readonly today = computed(() => {
		this.entry();
		return todayInBerlin(new Date());
	});
	protected readonly years = computed(() => yearsOf(this.log(), this.today()));
	private readonly chosenYear = signal<number | null>(null);
	/** The chosen year, else the running one, else the last one that has weeks; null without any. */
	protected readonly year = computed<number | null>(() => {
		const years = this.years();
		const wanted = this.chosenYear() ?? isoWeekOf(this.today()).year;
		return years.includes(wanted) ? wanted : (years.at(0) ?? null);
	});

	/**
	 * A week stays chosen only as long as the same can be done with it, so nothing stays chosen after
	 * an action, and a reload for a file leaves the choice alone.
	 */
	private readonly choice = linkedSignal<
		{ log: ReturnType<typeof logOf>; today: string; year: number | null },
		Choice
	>({
		computation: ({ log, today, year }, previous) =>
			previous?.source.year === year
				? new Map([...previous.value].filter(([week, use]) => useOf(week, log, today) === use))
				: new Map(),
		source: () => ({ log: this.log(), today: this.today(), year: this.year() }),
	});
	protected readonly chosen = computed<ReadonlySet<string>>(() => new Set(this.choice().keys()));
	/** An action was pressed without a week it is for. */
	private readonly missed = linkedSignal<Choice, WeekUse | null>({
		computation: () => null,
		source: this.choice,
	});
	protected readonly chosenText = computed(() => {
		const missed = this.missed();
		if (missed !== null) return this.i18n.translate(HINTS[missed]);
		const count = this.chosen().size;
		return count === 0 ? '' : this.i18n.translate('maintenance.weeks.chosen', { count });
	});

	protected readonly summary = computed(() => {
		const year = this.year();
		return year === null
			? ''
			: summaryText(yearSummary(this.log(), year, this.today()), year, this.translator);
	});

	/** All marks, oldest first. */
	private readonly marks = computed(() => {
		const marks = [...this.log().marks];
		// oxlint-disable-next-line unicorn/no-array-sort -- a copy; the web app targets ES2022, without `toSorted`
		return marks.sort((one, other) => one.week.localeCompare(other.week));
	});
	private readonly marksOfYear = computed(() =>
		this.marks().filter(({ week }) => isoWeekOf(week).year === this.year()),
	);
	/** Those with a week of the year, newest first, with all their weeks. */
	protected readonly confirmations = computed(() => {
		const shown = new Set(this.marksOfYear().map(({ confirmationId }) => confirmationId));
		const cards = this.entry()
			.confirmations.filter(({ id }) => shown.has(id))
			.map(({ createdAt, createdBy, files, id }) => {
				const marks = this.marks().filter(({ confirmationId }) => confirmationId === id);
				return {
					date: formatBerlinDate(new Date(createdAt), this.i18n.locale()),
					files,
					id,
					name: createdBy.name ?? this.i18n.translate('audit.deletedPerson'),
					notes: marks
						.filter(({ note, result }) => result === 'defect' || note !== null)
						.map((mark) => ({ text: this.noteText(mark), week: mark.week })),
					owner: { id, kind: 'confirmation' as const },
					weeks: this.weeksText(marks.map(({ week }) => week)),
				};
			});
		cards.reverse();
		return cards;
	});
	protected readonly dropped = computed(() =>
		this.marksOfYear()
			.filter(({ state }) => state === 'dropped')
			.map(({ reason, week }) => ({
				text: this.i18n.translate('maintenance.weeks.lineOf', {
					text: reason ?? '',
					week: this.weeksText([week]),
				}),
				week,
			})),
	);

	protected chooseYear(target: EventTarget | null): void {
		if (target instanceof HTMLSelectElement) this.chosenYear.set(Number(target.value));
	}

	protected toggle(week: string): void {
		const use = useOf(week, this.log(), this.today());
		this.choice.update((choice) => {
			const next = new Map(choice);
			if (!next.delete(week) && use !== null) next.set(week, use);
			return next;
		});
	}

	protected press(action: WeeksAction): void {
		if (this.busy()) return;
		const weeks = [...this.choice()]
			.filter(([, use]) => use === NEEDS[action])
			.map(([week]) => week);
		// oxlint-disable-next-line unicorn/no-array-sort -- as above
		weeks.sort();
		this.missed.set(weeks.length === 0 ? NEEDS[action] : null);
		if (weeks.length > 0) this.action.emit({ action, weeks });
	}

	private weeksText(weeks: readonly string[]): string {
		return weeksText(weeks, this.translator, this.year() ?? undefined);
	}

	private noteText({ note, result, week }: WeekMark): string {
		const what = result === 'defect' ? `${this.i18n.translate(RESULT_KEYS[result])}. ` : '';
		const text = `${what}${note ?? ''}`;
		return this.i18n.translate('maintenance.weeks.lineOf', {
			text,
			week: this.weeksText([week]),
		});
	}
}

export type { WeeksRequest };
export { WeeklySectionComponent };
