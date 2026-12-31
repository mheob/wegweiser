/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	linkedSignal,
	signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { intlTag, type MessageKey } from '@wegweiser/shared';

import { ProblemAlertComponent } from '#/auth/problem-alert';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { phoneHref } from '#/providers/phone-href';
import { searchProviders, tradesInUse } from '#/providers/provider-search';
import { ProvidersApi } from '#/providers/providers-api';
import { IconComponent } from '#/ui/icon';

/**
 * The service providers with their trades and phone, with a search, a filter by trade and a switch
 * for the archived ones. Unlike the task lists it keeps nothing after a failed load: the rows are
 * contact details.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, ProblemAlertComponent, RouterLink, TPipe],
	selector: 'app-providers-page',
	styleUrl: './providers-page.css',
	templateUrl: './providers-page.html',
})
export class ProvidersPage {
	private readonly api = inject(ProvidersApi);
	private readonly i18n = inject(I18n);
	private readonly session = inject(SessionStore);
	private readonly tag = computed(() => intlTag(this.i18n.locale()));

	private readonly account = computed(() => this.session.me()?.id);

	protected readonly archived = signal(false);
	/** What was searched and chosen belongs to the account, as the list does. */
	protected readonly text = linkedSignal({ computation: () => '', source: this.account });
	protected readonly trade = linkedSignal({ computation: () => '', source: this.account });

	protected readonly problem = computed<MessageKey | null>(() => {
		const error = this.api.providers.error();
		const refused: number = HttpStatusCode.Forbidden;
		if (
			!this.session.can('providers.manage') ||
			(error instanceof HttpErrorResponse && error.status === refused)
		) {
			return 'providers.problem.forbidden';
		}
		return error === undefined ? null : 'providers.problem.load';
	});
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
		this.found(this.archived()).map(({ archivedAt, company, id, phone, trades }) => ({
			archived: archivedAt !== null,
			company,
			id,
			phone,
			phoneHref: phone === null ? null : phoneHref(phone),
			trades: trades.join(', '),
		})),
	);
	protected readonly noMatch = computed<MessageKey>(() =>
		this.found(true).length > 0 ? 'providers.noMatchArchived' : 'providers.noMatch',
	);

	public constructor() {
		// The list may be from an earlier visit.
		this.api.providers.reload();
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

	private found(archived: boolean): ReturnType<typeof searchProviders> {
		const filter = { archived, text: this.text(), trade: this.trade() };
		return searchProviders(this.providers(), filter, this.tag());
	}
}
