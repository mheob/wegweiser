/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	ElementRef,
	inject,
	input,
	linkedSignal,
	output,
} from '@angular/core';
import {
	formatBerlinDate,
	isoWeekOf,
	MAX_WEEKS_AT_ONCE,
	type MaintenanceDetail,
	type MessageKey,
	missingWeeks,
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
import { summaryText, weeksList, weeksText } from '#/maintenance/weeks-text';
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

/** Why an action was not done: no week is chosen that it is for, or too many are. */
type Missed = WeekUse | 'tooMany';

const HINTS: Readonly<Record<Missed, MessageKey>> = {
	enter: 'maintenance.weeks.chooseOpen',
	takeBack: 'maintenance.weeks.chooseMarked',
	tooMany: 'maintenance.weeks.chooseFewer',
};

const yearOf = (week: string): number => isoWeekOf(week).year;

/** What the choice depends on. */
interface Weeks {
	readonly log: ReturnType<typeof logOf>;
	readonly today: string;
}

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

	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly i18n = inject(I18n);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	protected readonly log = computed(() => logOf(this.entry()));
	/** Read anew with each state of the entry: the page may stay open overnight. */
	protected readonly today = computed(() => {
		this.entry();
		return todayInBerlin(new Date());
	});
	protected readonly years = computed(() => yearsOf(this.log(), this.today()));
	/** It opens on the year of the oldest missing week, else on the running one, and stays there. */
	private readonly chosenYear = linkedSignal<Weeks, number>({
		computation: ({ log, today }, previous) =>
			previous?.value ?? yearOf(missingWeeks(log, today).at(0) ?? today),
		source: () => ({ log: this.log(), today: this.today() }),
	});
	/** The chosen year, else the last one that has weeks; null without any. */
	protected readonly year = computed<number | null>(() => {
		const years = this.years();
		const wanted = this.chosenYear();
		return years.includes(wanted) ? wanted : (years.at(0) ?? null);
	});

	/**
	 * A week stays chosen only as long as the same can be done with it, so nothing stays chosen after
	 * an action, and a reload for a file leaves the choice alone. It is kept in another year: the
	 * weeks around the turn of a year are confirmed together.
	 */
	private readonly choice = linkedSignal<Weeks, Choice>({
		computation: ({ log, today }, previous) =>
			new Map(
				[...(previous?.value ?? [])].filter(([week, use]) => useOf(week, log, today) === use),
			),
		source: () => ({ log: this.log(), today: this.today() }),
	});
	protected readonly chosen = computed<ReadonlySet<string>>(() => new Set(this.choice().keys()));
	/** Weeks are chosen that the strip does not show. */
	protected readonly choseElsewhere = computed(() =>
		[...this.chosen()].some((week) => yearOf(week) !== this.year()),
	);
	/** An action was pressed and could not be done. */
	private readonly missed = linkedSignal<Choice, Missed | null>({
		computation: () => null,
		source: this.choice,
	});
	protected readonly chosenText = computed(() => {
		const missed = this.missed();
		if (missed !== null) {
			return this.i18n.translate(HINTS[missed], { max: String(MAX_WEEKS_AT_ONCE) });
		}
		const count = this.chosen().size;
		if (count === 0) return '';
		return this.choseElsewhere()
			? this.i18n.translate('maintenance.weeks.chosenWeeks', {
					count,
					weeks: weeksList([...this.chosen()], this.translator),
				})
			: this.i18n.translate('maintenance.weeks.chosen', { count });
	});

	protected readonly summary = computed(() => {
		const year = this.year();
		return year === null
			? ''
			: summaryText(yearSummary(this.log(), year, this.today()), this.translator);
	});

	/** All marks, oldest first. */
	private readonly marks = computed(() => {
		const marks = [...this.log().marks];
		// oxlint-disable-next-line unicorn/no-array-sort -- a copy; the web app targets ES2022, without `toSorted`
		return marks.sort((one, other) => one.week.localeCompare(other.week));
	});
	private readonly marksOfYear = computed(() =>
		this.marks().filter(({ week }) => yearOf(week) === this.year()),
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

	protected clear(): void {
		this.choice.set(new Map());
		// The button goes away with the choice.
		this.host.nativeElement.querySelector<HTMLElement>('#weeks-title')?.focus();
	}

	protected press(action: WeeksAction): void {
		if (this.busy()) return;
		const weeks = [...this.choice()]
			.filter(([, use]) => use === NEEDS[action])
			.map(([week]) => week);
		// oxlint-disable-next-line unicorn/no-array-sort -- as above
		weeks.sort((a, b) => a.localeCompare(b));
		const first = weeks.at(0);
		if (first === undefined || weeks.length > MAX_WEEKS_AT_ONCE) {
			this.missed.set(first === undefined ? NEEDS[action] : 'tooMany');
			return;
		}
		this.missed.set(null);
		// What comes of it is then on the page.
		if (!weeks.some((week) => yearOf(week) === this.year())) this.chosenYear.set(yearOf(first));
		this.action.emit({ action, weeks });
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
