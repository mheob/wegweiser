/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	type ElementRef,
	inject,
	linkedSignal,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
	type ApiErrorCode,
	intlTag,
	type ListedProvider,
	type MessageKey,
	type ProviderInput,
} from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { catchLostFocus } from '#/providers/lost-focus';
import { phoneHref } from '#/providers/phone-href';
import { ProviderDialogComponent } from '#/providers/provider-dialog';
import { ProviderNotice } from '#/providers/provider-notice';
import { loadProblem } from '#/providers/provider-problem-text';
import { searchProviders, tradesInUse } from '#/providers/provider-search';
import { ProvidersApi } from '#/providers/providers-api';
import { IconComponent } from '#/ui/icon';

/**
 * The service providers with their trades, phone and number of open tasks, with a search, a filter by
 * trade and a switch for the archived ones, and the form that creates one. Unlike the task lists it
 * keeps nothing after a failed load: the rows are contact details.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, ProblemAlertComponent, ProviderDialogComponent, RouterLink, TPipe],
	selector: 'app-providers-page',
	styleUrl: './providers-page.css',
	templateUrl: './providers-page.html',
})
export class ProvidersPage {
	private readonly api = inject(ProvidersApi);
	private readonly i18n = inject(I18n);
	private readonly destroyRef = inject(DestroyRef);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);
	private readonly tag = computed(() => intlTag(this.i18n.locale()));

	private readonly account = computed(() => this.session.me()?.id);

	protected readonly archived = signal(false);
	/** What was searched and chosen belongs to the account, as the list does. */
	protected readonly text = linkedSignal({ computation: () => '', source: this.account });
	protected readonly trade = linkedSignal({ computation: () => '', source: this.account });
	protected readonly creating = linkedSignal({ computation: () => false, source: this.account });
	/** The company of the provider that was just deleted on its page. */
	protected readonly deleted = linkedSignal<string | undefined, string | null>({
		computation: (_, previous) =>
			previous === undefined ? untracked(() => this.deletedBefore()) : null,
		source: this.account,
	});
	protected readonly busy = signal(false);
	protected readonly formProblem = signal<ApiErrorCode | null>(null);
	private readonly notice = viewChild.required<ElementRef<HTMLElement>>('notice');

	protected readonly problem = computed<MessageKey | null>(() => {
		const allowed = this.session.can('providers.manage');
		return loadProblem(this.api.providers.error(), allowed, 'providers.problem.load');
	});
	protected readonly mayCreate = computed(() => this.problem() !== 'providers.problem.forbidden');
	protected readonly loading = computed(
		() => this.problem() === null && !this.api.providers.hasValue(),
	);
	protected readonly providers = computed(() =>
		this.problem() === null && this.api.providers.hasValue()
			? this.api.providers.value().providers
			: [],
	);
	/** The trades of the providers the switch shows; a chosen one stays, or the select would lie. */
	protected readonly trades = computed(() => {
		const shown = this.providers().filter(
			({ archivedAt }) => archivedAt === null || this.archived(),
		);
		const chosen = this.trade() === '' ? [] : [{ trades: [this.trade()] }];
		return tradesInUse([...chosen, ...shown], this.tag());
	});
	protected readonly rows = computed(() =>
		this.found(this.archived()).map(({ archivedAt, company, id, openTasks, phone, trades }) => ({
			archived: archivedAt !== null,
			company,
			id,
			openTasks,
			phone,
			phoneHref: phone === null ? null : phoneHref(phone),
			trades: trades.join(', '),
		})),
	);
	protected readonly empty = computed(
		() => this.problem() === null && !this.loading() && this.providers().length === 0,
	);
	protected readonly noMatch = computed<MessageKey>(() =>
		this.found(true).length > 0 ? 'providers.noMatchArchived' : 'providers.noMatch',
	);

	/** The list was here, so its controls may have had the focus. */
	private readonly shown = linkedSignal<{ account: string | undefined; there: boolean }, boolean>({
		computation: ({ account, there }, previous) =>
			there || (previous?.value === true && previous.source.account === account),
		source: () => ({
			account: this.account(),
			there: this.problem() === null && !this.loading(),
		}),
	});
	private readonly returnFocus = catchLostFocus(
		() => this.shown() && this.problem() !== null && !this.creating(),
	);

	public constructor() {
		// The list may be from an earlier visit, and tasks change elsewhere.
		this.api.providers.reload();
		// The button that had the focus went away with the page of the provider.
		if (this.deleted() !== null) {
			afterNextRender(() => {
				this.notice().nativeElement.focus();
			});
		}
	}

	protected openForm(): void {
		this.deleted.set(null);
		this.formProblem.set(null);
		this.creating.set(true);
	}

	protected closeForm(): void {
		this.creating.set(false);
		this.returnFocus('provider-create');
	}

	protected async create(input: ProviderInput): Promise<void> {
		if (this.busy()) return;
		const account = this.account();
		this.busy.set(true);
		this.formProblem.set(null);
		const result = await this.api.create(input);
		this.busy.set(false);
		// The person may be on another page by now, or be another one.
		if (this.destroyRef.destroyed || account !== this.account()) return;
		if (result.ok) await this.showCreated(result.value.id, input.company);
		else this.formProblem.set(result.error);
	}

	protected search(field: EventTarget | null): void {
		if (field instanceof HTMLInputElement) this.text.set(field.value);
	}

	protected chooseTrade(select: EventTarget | null): void {
		if (select instanceof HTMLSelectElement) this.trade.set(select.value);
	}

	protected showArchived(box: EventTarget | null): void {
		if (box instanceof HTMLInputElement) this.archived.set(box.checked);
	}

	private async showCreated(id: string, company: string): Promise<void> {
		this.creating.set(false);
		const info = new ProviderNotice('created', company);
		await this.router.navigate(['/dienstleister', id], { info });
	}

	private deletedBefore(): string | null {
		const info: unknown = this.router.currentNavigation()?.extras.info;
		return info instanceof ProviderNotice && info.done === 'deleted' ? info.company : null;
	}

	private found(archived: boolean): ListedProvider[] {
		const filter = { archived, text: this.text(), trade: this.trade() };
		return searchProviders(this.providers(), filter, this.tag());
	}
}
