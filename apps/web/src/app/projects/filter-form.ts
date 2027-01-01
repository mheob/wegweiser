/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and shared types are mutable */
import { NgTemplateOutlet } from '@angular/common';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	inject,
	input,
	model,
	output,
	signal,
	viewChild,
} from '@angular/core';
import {
	intlTag,
	type ListField,
	MAX_FIELD_TEXT,
	type MessageKey,
	type ProjectDetail,
	type Translator,
} from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { type Draft, draftOf, filterOf, type Place, type Problem } from '#/projects/filter-draft';
import { choicesOf, goneText } from '#/projects/filter-text';
import { tradesInUse } from '#/providers/provider-search';
import { TradesSource } from '#/providers/trades-source';
import { FieldFilters } from '#/tasks/field-filters';
import { isWritten, readDate, readTyped } from '#/tasks/field-input';
import { invalidText } from '#/tasks/field-problems';
import { IconComponent } from '#/ui/icon';

/** What to do about a problem that does not depend on what was typed. */
const PROBLEM_KEYS: Readonly<Record<Exclude<Problem['code'], 'invalid'>, MessageKey>> = {
	choose: 'tasks.filter.chooseError',
	field: 'tasks.filter.fieldError',
	order: 'tasks.filter.orderError',
	range: 'tasks.filter.rangeError',
	text: 'tasks.filter.textError',
	trade: 'tasks.filter.tradeError',
};

interface Refused {
	readonly fieldId: string | null;
	readonly problems: readonly Problem[];
}

const LIMITS = ['from', 'to'] as const;
type LimitPlace = (typeof LIMITS)[number];

/**
 * Sets the filter of one field: first the field, then what it must hold. Nothing applies before the
 * person says so, and what was typed stays while the form is open, also for the other fields.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, NgTemplateOutlet, TPipe],
	selector: 'app-filter-form',
	styleUrl: './filter-form.css',
	templateUrl: './filter-form.html',
})
export class FilterFormComponent {
	public readonly project = input.required<ProjectDetail>();
	/** The id of the chosen field, null for none. */
	public readonly fieldId = model<string | null>(null);
	/** A filter was set: the id of its field. */
	public readonly applied = output<string>();

	private readonly filters = inject(FieldFilters);
	private readonly i18n = inject(I18n);
	private readonly session = inject(SessionStore);
	protected readonly source = inject(TradesSource);
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);
	private readonly form = viewChild.required<ElementRef<HTMLFormElement>>('form');

	/** What was set since the form opened, by the id of the field. */
	private readonly drafts = signal<ReadonlyMap<string, Draft>>(new Map());
	/** What was refused, and for which field: the page may open the form for another one. */
	private readonly refused = signal<Refused>({ fieldId: null, problems: [] });
	private readonly problems = computed(() => {
		const { fieldId, problems } = this.refused();
		return fieldId === this.fieldId() ? problems : [];
	});

	/** Each field has controls of its own: a half-typed date stays in its control. */
	protected readonly limits = computed(() =>
		LIMITS.map((at) => ({ at, key: `${at} ${this.fieldId() ?? ''}` })),
	);
	protected readonly maxText = MAX_FIELD_TEXT;
	protected readonly field = computed<ListField | null>(
		() => this.project().fields.find(({ id }) => id === this.fieldId()) ?? null,
	);
	protected readonly canTrade = computed(
		() => this.field()?.type === 'provider' && this.session.can('providers.manage'),
	);
	protected readonly draft = computed<Draft | null>(() => {
		const field = this.field();
		if (field === null) return null;
		const draft = this.drafts().get(field.id) ?? this.setBefore(field);
		return this.canTrade() ? draft : { ...draft, by: 'value' };
	});
	/** What the chosen field needs; null without one and while it must be empty. */
	protected readonly kind = computed(() => {
		const field = this.field();
		const draft = this.draft();
		if (field === null || draft === null || draft.empty) return null;
		if (draft.by === 'trade') return 'trade';
		if (field.type === 'text') return 'text';
		return isWritten(field.type) || field.type === 'date' ? 'range' : 'choices';
	});
	protected readonly choices = computed(() => {
		const field = this.field();
		const draft = this.draft();
		if (field === null || draft === null) return [];
		const shown = { locale: this.i18n.locale(), t: this.translator };
		const offered = choicesOf(field, this.project(), shown);
		// A deleted option is gone for good; people and companies may come back.
		const gone =
			field.type === 'choice'
				? []
				: draft.known.filter((id) => offered.every((choice) => choice.id !== id));
		return [
			...offered,
			...gone.map((id) => ({ id, mark: null, text: goneText(field.type, 1, shown) })),
		].map(({ id, mark, text }) => ({
			checked: draft.ids.includes(id),
			id,
			text: mark === null ? text : this.i18n.translate('tasks.fields.marked', { mark, name: text }),
		}));
	});
	/** The trades to choose from. The chosen one stays, or the select would lie. */
	protected readonly trades = computed(() => {
		const chosen = this.draft()?.trade ?? '';
		return tradesInUse(
			[{ trades: chosen === '' ? [] : [chosen] }, { trades: [...this.source.trades()] }],
			intlTag(this.i18n.locale()),
		);
	});
	/** What is wrong, in words, by its place. */
	protected readonly errors = computed<Readonly<Partial<Record<Place, string>>>>(() =>
		Object.fromEntries(this.problems().map((problem) => [problem.at, this.textOf(problem)])),
	);

	protected errorAt(at: Place): string | undefined {
		return this.errors()[at];
	}

	protected chooseField(select: EventTarget | null): void {
		if (!(select instanceof HTMLSelectElement)) return;
		this.refuse([]);
		this.fieldId.set(select.value === '' ? null : select.value);
	}

	protected chooseEmpty(box: EventTarget | null): void {
		if (box instanceof HTMLInputElement) this.edit({ empty: box.checked });
	}

	protected chooseBy(by: Draft['by']): void {
		this.edit({ by });
		// The trades may be from an earlier visit.
		if (by === 'trade') this.source.load(this.project());
	}

	protected chooseTrade(select: EventTarget | null): void {
		if (select instanceof HTMLSelectElement) this.edit({ trade: select.value });
	}

	protected toggle(id: string, box: EventTarget | null): void {
		const draft = this.draft();
		if (!(box instanceof HTMLInputElement) || draft === null) return;
		const others = draft.ids.filter((other) => other !== id);
		this.edit({
			ids: box.checked ? [...others, id] : others,
			known: [...new Set([...draft.known, id])],
		});
	}

	protected typeText(control: EventTarget | null): void {
		if (control instanceof HTMLInputElement) this.edit({ text: control.value });
	}

	protected typeLimit(at: LimitPlace, control: EventTarget | null): void {
		const field = this.field();
		const draft = this.draft();
		if (!(control instanceof HTMLInputElement) || field === null || draft === null) return;
		const entry = isWritten(field.type)
			? readTyped(field.type, control.value, this.i18n.locale())
			: readDate(control, draft[at].text);
		this.edit({ [at]: entry }, at);
	}

	/** The button goes away with the failure, so the focus moves on before. */
	protected retry(): void {
		this.focus('trade');
		this.source.load(this.project());
	}

	protected apply(event: Event): void {
		event.preventDefault();
		this.readDates();
		const field = this.field();
		const draft = this.draft();
		if (field === null || draft === null) this.refuse([{ at: 'field', code: 'field' }]);
		else this.set(field, draft);
	}

	private set(field: ListField, draft: Draft): void {
		const { filter, problems } = filterOf(field, draft, this.i18n.locale());
		if (filter === null) {
			this.refuse(problems);
			return;
		}
		this.filters.set(this.project().id, field.id, filter);
		this.applied.emit(field.id);
	}

	/**
	 * The browser does not tell of every part of a date that is typed or emptied: only the control knows
	 * whether it is complete.
	 */
	private readDates(): void {
		if (this.field()?.type !== 'date') return;
		for (const at of LIMITS) this.typeLimit(at, this.control(at));
	}

	private refuse(problems: readonly Problem[]): void {
		this.refused.set({ fieldId: this.fieldId(), problems });
		for (const { at } of problems.slice(0, 1)) this.focus(at);
	}

	/**
	 * @param changes - What the person set for the chosen field.
	 * @param at - The limit it is about: what is unclear in the other one stays marked.
	 */
	private edit(changes: Partial<Draft>, at?: LimitPlace): void {
		const field = this.field();
		const draft = this.draft();
		if (field === null || draft === null) return;
		this.drafts.update((all) => new Map(all).set(field.id, { ...draft, ...changes }));
		const problems = this.problems().filter(
			(problem) => at !== undefined && problem.at !== at && problem.code === 'invalid',
		);
		this.refused.set({ fieldId: field.id, problems });
	}

	private setBefore(field: ListField): Draft {
		const filter = this.filters.active(this.project()).get(field.id);
		return draftOf(field, filter, this.i18n.locale());
	}

	private textOf({ at, code }: Problem): string {
		const field = this.field();
		const draft = this.draft();
		if (code !== 'invalid') return this.i18n.translate(PROBLEM_KEYS[code]);
		if (field === null || draft === null) return '';
		const { text } = at === 'to' ? draft.to : draft.from;
		return invalidText(field.type, text, this.translator, this.i18n.locale());
	}

	private control(at: Place): HTMLElement | null {
		return this.form().nativeElement.querySelector(
			at === 'ids' ? '.filter-choices input' : `#task-filter-${at}`,
		);
	}

	private focus(at: Place): void {
		this.control(at)?.focus();
	}
}
