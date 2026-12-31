/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	Injector,
	input,
	linkedSignal,
	output,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
	type ApiErrorCode,
	intlTag,
	type MessageKey,
	type Provider,
	type ProviderInput,
	sameName,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { ConfirmDialogComponent } from '#/projects/confirm-dialog';
import { isComposing } from '#/providers/composing';
import { ContactFieldsComponent } from '#/providers/contact-fields';
import {
	addTrades,
	checkDraft,
	draftOf,
	isChanged,
	type ProviderDraft,
} from '#/providers/provider-draft';
import { formProblem } from '#/providers/provider-problem-text';
import { tradesInUse } from '#/providers/provider-search';
import { TradeInputComponent } from '#/providers/trade-input';
import { IconComponent } from '#/ui/icon';

type TextField = 'address' | 'company' | 'email' | 'note' | 'phone';

/** The fields without a rule of their own. */
const LINES: readonly { name: TextField; labelKey: MessageKey; type: string }[] = [
	{ labelKey: 'providers.form.phone', name: 'phone', type: 'tel' },
	{ labelKey: 'providers.form.email', name: 'email', type: 'email' },
];
const TEXTS: readonly { name: TextField; labelKey: MessageKey; rows: number }[] = [
	{ labelKey: 'providers.form.address', name: 'address', rows: 3 },
	{ labelKey: 'providers.form.note', name: 'note', rows: 4 },
];

/**
 * The form of a service provider. It opens as a modal dialog when it is created and reports with
 * `dismissed` when it was closed. The page closes it by removing it after a success; a refusal comes
 * back as `problem` and the dialog stays open.
 *
 * It holds the typed values itself. Another `provider` reaches the fields only after the person asked
 * for it (`latestWanted`), so nothing that happens behind the form changes it. Closing a changed form
 * asks first.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { '(keydown.escape)': 'escape($event)' },
	imports: [
		ConfirmDialogComponent,
		ContactFieldsComponent,
		IconComponent,
		ProblemAlertComponent,
		RouterLink,
		TPipe,
		TradeInputComponent,
	],
	selector: 'app-provider-dialog',
	styleUrl: './provider-dialog.css',
	templateUrl: './provider-dialog.html',
})
export class ProviderDialogComponent {
	public readonly busy = input(false);
	/** All providers, for the hint about the name and for the trades. */
	public readonly known = input<readonly Provider[]>([]);
	public readonly problem = input<ApiErrorCode | null>(null);
	/** The provider to edit; null creates one. */
	public readonly provider = input.required<Provider | null>();

	public readonly dismissed = output();
	/** The person wants the state someone else saved: the page hands it in as `provider`. */
	public readonly latestWanted = output();
	public readonly submitted = output<ProviderInput>();

	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

	/** The form as it was filled last. */
	private readonly base = signal<ProviderDraft | null>(null);
	/** The fields a save was refused for: an error shows there until the field is right. */
	private readonly refused = signal<ReadonlySet<string>>(new Set());
	private readonly waitsForLatest = signal(false);
	protected readonly loadingLatest = computed(() => this.busy() && this.waitsForLatest());
	/** The person answered the question, or nothing would be lost. */
	private mayClose = false;

	protected readonly lines = LINES;
	protected readonly texts = TEXTS;
	protected readonly draft = signal(draftOf(null));
	/** The question on top of the form, and whether it was answered with yes. */
	protected readonly asking = signal<'discard' | 'latest' | null>(null);
	private agreed = false;
	protected readonly refilled = signal(false);

	private readonly others = computed(() =>
		this.known().filter(({ id }) => id !== this.provider()?.id),
	);
	protected readonly inUse = computed(() =>
		tradesInUse(this.others(), intlTag(this.i18n.locale())),
	);
	/** The spellings a typed trade takes; one this provider has already may be spelled anew. */
	protected readonly spellings = computed(() =>
		this.inUse().filter(
			(known) => !(this.provider()?.trades ?? []).some((trade) => sameName(trade, known)),
		),
	);
	protected readonly namesake = computed(() =>
		this.others().find(({ company }) => sameName(company, this.draft().company)),
	);
	protected readonly problemKey = computed(() => {
		const code = this.problem();
		return code === null ? null : formProblem(code);
	});
	/**
	 * Someone else saved. It stays so until their state is in the form: a new attempt clears the
	 * problem first, and it may fail.
	 */
	protected readonly outdated = linkedSignal<ApiErrorCode | null, boolean>({
		computation: (code, previous) =>
			code === 'provider_changed' ||
			((code === null || code === 'request_failed') && previous?.value === true),
		source: this.problem,
	});
	protected readonly problems = computed<ReadonlyMap<string, string>>(() => {
		const refused = this.refused();
		if (refused.size === 0) return new Map();
		return new Map(
			[...checkDraft(this.complete()).problems]
				.filter(([field]) => refused.has(field))
				.map(([field, { key, params }]) => [field, this.i18n.translate(key, params)]),
		);
	});

	public constructor() {
		effect(() => {
			const provider = this.provider();
			untracked(() => {
				if (this.base() === null) this.fill(provider);
				else if (this.waitsForLatest()) this.refill(provider);
			});
		});
		afterNextRender(() => {
			this.open();
			// The browser would pick the part that scrolls.
			this.dialog().nativeElement.querySelector<HTMLElement>('#provider-company')?.focus();
		});
	}

	protected edit(field: TextField, target: EventTarget | null): void {
		if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
			this.patch({ [field]: target.value });
		}
	}

	protected patch(changes: Partial<ProviderDraft>): void {
		this.draft.update((draft) => ({ ...draft, ...changes }));
		this.refilled.set(false);
	}

	protected submit(event: Event): void {
		event.preventDefault();
		if (this.busy()) return;
		this.waitsForLatest.set(false);
		const { input: provider, problems } = checkDraft(this.complete());
		this.refused.set(new Set(problems.keys()));
		if (provider === null) this.focusLater('[aria-invalid="true"]');
		else this.submitted.emit(provider);
	}

	/** Asks before something typed is lost, else closes. */
	protected cancel(): void {
		if (this.busy()) return;
		if (this.changed()) this.asking.set('discard');
		else this.close();
	}

	/**
	 * Escape in the form. The key is handled itself: a browser lets a page stop its close request only
	 * once between two actions of the person. Escape in the question above closes that alone.
	 *
	 * @param event - The key press.
	 */
	protected escape(event: Event): void {
		const { target } = event;
		// Then it only drops a character that is being composed.
		if (isComposing(event)) return;
		if (target instanceof Node && this.dialog().nativeElement.contains(target)) {
			this.closeRequest(event);
		}
	}

	/**
	 * Any other wish to close, such as the back gesture of a phone.
	 *
	 * @param event - The `cancel` event of the dialog.
	 */
	protected closeRequest(event: Event): void {
		event.preventDefault();
		this.cancel();
	}

	/** The dialog closed. When nobody agreed to that, it opens again with everything typed. */
	protected closed(): void {
		if (this.mayClose || (!this.busy() && !this.changed())) {
			this.dismissed.emit();
			return;
		}
		this.open();
		this.cancel();
	}

	protected askForLatest(): void {
		if (this.busy()) return;
		if (this.changed()) this.asking.set('latest');
		else this.wantLatest();
	}

	protected agree(): void {
		this.agreed = true;
	}

	/** The question closed. Only now can the focus go back to the page or into the form. */
	protected answered(): void {
		const question = this.asking();
		const { agreed } = this;
		this.asking.set(null);
		this.agreed = false;
		if (!agreed) return;
		if (question === 'latest') this.wantLatest();
		else this.close();
	}

	private wantLatest(): void {
		this.waitsForLatest.set(true);
		this.latestWanted.emit();
	}

	private changed(): boolean {
		const base = this.base();
		return base !== null && isChanged(this.draft(), base);
	}

	/** @returns The form with the text left in the trade field counted as a trade. */
	private complete(): ProviderDraft {
		const draft = this.draft();
		const { rest, trades } = addTrades(draft.trades, draft.trade, this.spellings());
		return { ...draft, trade: '', trades: [...trades, ...rest] };
	}

	private fill(provider: Provider | null): void {
		const draft = draftOf(provider);
		this.base.set(draft);
		this.draft.set(draft);
		this.refused.set(new Set());
	}

	private refill(provider: Provider | null): void {
		this.waitsForLatest.set(false);
		this.fill(provider);
		this.outdated.set(false);
		this.refilled.set(true);
		this.focusLater('#provider-company');
	}

	private open(): void {
		const dialog = this.dialog().nativeElement;
		if (!dialog.open) dialog.showModal();
	}

	private close(): void {
		this.mayClose = true;
		this.dialog().nativeElement.close();
	}

	/** @param selector - What gets the focus once the form shows its new state. */
	private focusLater(selector: string): void {
		afterNextRender(
			() => {
				this.dialog().nativeElement.querySelector<HTMLElement>(selector)?.focus();
			},
			{ injector: this.injector },
		);
	}
}
