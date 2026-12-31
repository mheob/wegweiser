/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	Injector,
	input,
	linkedSignal,
	model,
	signal,
	viewChild,
	viewChildren,
} from '@angular/core';
import { MAX_TRADE, type MessageKey, sameName } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { isComposing } from '#/providers/composing';
import { addTrades } from '#/providers/provider-draft';
import { IconComponent } from '#/ui/icon';

/** What the field did last, for the live region. */
interface Note {
	readonly key: MessageKey;
	readonly trade: string;
}

/**
 * The trades of a provider as chips that can be removed, and a field that adds one with Enter, a
 * comma or its button, with the trades in use as suggestions.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-trade-input',
	styleUrl: './trade-input.css',
	templateUrl: './trade-input.html',
})
export class TradeInputComponent {
	/** The form is being sent: nothing can be changed. */
	public readonly busy = input(false);
	/** The trades of the other providers, offered as suggestions. */
	public readonly inUse = input<readonly string[]>([]);
	/** The spellings a typed trade takes. */
	public readonly spellings = input<readonly string[]>([]);
	/** The text of an error of the form. */
	public readonly problem = input<string | null>(null);
	/** What stands in the field and is no trade yet. */
	public readonly text = model.required<string>();
	public readonly trades = model.required<readonly string[]>();

	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
	private readonly removeButtons = viewChildren<ElementRef<HTMLButtonElement>>('removeButton');

	/** Adding failed; it holds until the text changes. */
	private readonly tooLong = linkedSignal({ computation: () => false, source: this.text });
	protected readonly note = signal<Note | null>(null);
	protected readonly error = computed(
		() =>
			this.problem() ??
			(this.tooLong()
				? this.i18n.translate('providers.form.tooLong', { max: String(MAX_TRADE) })
				: null),
	);
	protected readonly suggestions = computed(() =>
		this.inUse().filter((known) => !this.trades().some((trade) => sameName(trade, known))),
	);

	/**
	 * A comma adds the trade, but not while an input method still composes the text.
	 *
	 * @param event - The input, or the end of a composition.
	 */
	protected type(event: Event): void {
		const { value } = this.field().nativeElement;
		this.note.set(null);
		if (value.includes(',') && !isComposing(event) && !this.busy()) this.add(value);
		else this.text.set(value);
	}

	/**
	 * Enter adds the trade; it must not send the form.
	 *
	 * @param event - The key press.
	 */
	protected enter(event: Event): void {
		// Then it only confirms a character.
		if (isComposing(event)) return;
		event.preventDefault();
		if (!this.busy()) this.add(this.text());
	}

	protected press(): void {
		if (this.busy()) return;
		this.add(this.text());
		this.field().nativeElement.focus();
	}

	protected remove(at: number): void {
		if (this.busy()) return;
		const trade = this.trades().at(at);
		if (trade === undefined) return;
		this.trades.set(this.trades().filter((_, index) => index !== at));
		this.note.set({ key: 'providers.form.tradeRemoved', trade });
		afterNextRender(
			() => {
				(this.removeButtons()[at] ?? this.field()).nativeElement.focus();
			},
			{ injector: this.injector },
		);
	}

	private add(typed: string): void {
		const before = this.trades();
		const { rest, trades } = addTrades(before, typed, this.spellings());
		const text = rest.join(', ');
		const added = trades.slice(before.length).join(', ');
		const tidy = typed.replaceAll(',', ' ').trim();
		if (added !== '') this.note.set({ key: 'providers.form.tradeAdded', trade: added });
		else if (text === '' && tidy !== '') {
			this.note.set({ key: 'providers.form.tradeTwice', trade: tidy });
		}
		this.trades.set(trades);
		this.keep(text);
	}

	/** @param text - What stays in the field, because it is too long for a trade. */
	private keep(text: string): void {
		this.text.set(text);
		this.tooLong.set(text !== '');
		// The signal may hold the same text as before, and then the binding leaves the field alone.
		this.field().nativeElement.value = text;
	}
}
