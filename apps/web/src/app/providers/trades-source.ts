/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { computed, effect, inject, Injectable, Injector, untracked } from '@angular/core';
import { intlTag, type ListedProvider, type ProjectDetail, sameName } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { tradesInUse } from '#/providers/provider-search';
import { ProvidersApi } from '#/providers/providers-api';
import type { CompaniesOfTrade } from '#/tasks/field-filter';

/** What is kept of a provider: no contact details. */
type Traded = Pick<ListedProvider, 'id' | 'trades'>;

/**
 * @param providers - The service providers.
 * @returns Which of them have a trade. Each trade is looked up once, as every task asks for it.
 */
function lookup(providers: readonly Traded[]): (trade: string) => ReadonlySet<string> {
	const known = new Map<string, ReadonlySet<string>>();
	return (trade) => {
		const ids =
			known.get(trade) ??
			new Set(
				providers
					.filter(({ trades }) => trades.some((own) => sameName(own, trade)))
					.map(({ id }) => id),
			);
		known.set(trade, ids);
		return ids;
	};
}

/**
 * The trades of the service providers, to filter tasks by them. They come with the list of the
 * providers and so with contact details: nothing is loaded before something here is read, and never
 * without `providers.manage`.
 */
@Injectable({ providedIn: 'root' })
class TradesSource {
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly session = inject(SessionStore);
	/** The answers of projects the trades were loaded for, or are being loaded. */
	private readonly covered = new WeakSet<ProjectDetail>();
	private asked = false;

	/** Archived providers too: their tasks are still there. Null while they are not known. */
	private readonly providers = computed<readonly Traded[] | null>(() => {
		const list = this.list();
		if (list?.hasValue() !== true) return null;
		return list.value().providers.map(({ id, trades }) => ({ id, trades }));
	});
	private readonly inUse = computed(() =>
		tradesInUse(this.providers() ?? [], intlTag(this.i18n.locale())),
	);
	private readonly lookup = computed(() => {
		const providers = this.providers();
		return providers === null ? null : lookup(providers);
	});

	public readonly companies: CompaniesOfTrade = (trade) => this.lookup()?.(trade) ?? null;

	public constructor() {
		// A computed keeps what it had until it is read: without the permission nothing may be left.
		effect(() => {
			if (this.session.can('providers.manage')) return;
			this.inUse();
			this.lookup();
		});
	}

	/** @returns Each trade once, sorted; none while they are not known. */
	public trades(): readonly string[] {
		return this.inUse();
	}

	public loading(): boolean {
		return this.list() !== null && this.providers() === null && !this.failed();
	}

	public failed(): boolean {
		const list = this.list();
		return list?.error() !== undefined && !list.isLoading();
	}

	/**
	 * Loads the trades again, after a failure or because they may be from an earlier visit. What is
	 * known stays in use meanwhile.
	 *
	 * @param project - The loaded project whose tasks they are for.
	 */
	public load(project: ProjectDetail): void {
		const list = this.list();
		if (list === null) return;
		// The first call here finds the load that reading the list has just started.
		const isCovered = list.isLoading() && (!this.asked || this.covered.has(project));
		this.asked = true;
		this.covered.add(project);
		if (isCovered || list.reload()) return;
		// The answer on its way may be older than the project: the api asks once more after it.
		this.injector.get(ProvidersApi).reload();
	}

	/**
	 * Loads the trades again if the project was loaded after them: its tasks may name a company that is
	 * not known yet, and the filter would hide them without a word.
	 *
	 * @param project - The loaded project whose tasks are filtered by trade.
	 */
	public follow(project: ProjectDetail): void {
		if (!this.covered.has(project)) this.load(project);
	}

	/** @returns The list; the first call with the permission creates the api, which loads it. */
	private list(): ProvidersApi['providers'] | null {
		if (!this.session.can('providers.manage')) return null;
		return untracked(() => this.injector.get(ProvidersApi)).providers;
	}
}

export { TradesSource };
