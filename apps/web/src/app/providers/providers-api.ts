/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables are mutable */
import { HttpClient, httpResource, type HttpResourceRef } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, type Signal } from '@angular/core';
import type {
	CreatedResponse,
	Provider,
	ProviderInput,
	ProviderListResponse,
	UpdateProviderRequest,
} from '@wegweiser/shared';
import {
	API_PATHS,
	createdResponseSchema,
	providerListResponseSchema,
	providerSchema,
} from '@wegweiser/shared';
import type { Observable } from 'rxjs';

import { type ApiResult, REQUEST_FAILED, sendRequest } from '#/api/api-result';
import { reloader } from '#/api/reloader';
import { SessionStore } from '#/auth/session-store';

/** What the api does with a resource after a change. */
interface Held {
	readonly drop: () => void;
	readonly reload: () => void;
}

/**
 * @param resource - A resource; call it in an injection context.
 * @returns How to forget what it loaded, and how to load it again.
 */
function held<T>(resource: HttpResourceRef<T | undefined>): Held {
	return {
		drop: () => {
			resource.set(undefined);
		},
		reload: reloader(resource),
	};
}

/**
 * The service providers. Every answer is checked against its schema. A successful change loads the
 * list and every open provider again. The answers hold contact details of people: they belong to the
 * account that was signed in and go away with it, with its permission and with a 403.
 */
@Injectable({ providedIn: 'root' })
export class ProvidersApi {
	private readonly http = inject(HttpClient);
	private readonly session = inject(SessionStore);
	/**
	 * Who asks: null while nobody may. It changes with the account and the permission only, not when
	 * the same person is loaded again.
	 */
	private readonly account = computed(() =>
		this.session.can('providers.manage') ? (this.session.me()?.id ?? null) : null,
	);

	/** Every provider, archived ones too, sorted by company. */
	public readonly providers = this.resource<ProviderListResponse>(
		() => API_PATHS.providers,
		(body) => providerListResponseSchema.parse(body),
	);

	private readonly list = held(this.providers);
	/** Each provider resource whose owner still lives. */
	private readonly open = new Set<Held>();

	/**
	 * One provider. Call it in an injection context, such as a field of a component: the resource
	 * lives as long as that context does.
	 *
	 * @param id - The id of the provider; an empty one asks nothing.
	 * @returns The resource; it loads again when the id changes and after every change.
	 */
	public provider(id: Signal<string>): HttpResourceRef<Provider | undefined> {
		const resource = this.resource<Provider>(
			() => (id() === '' ? undefined : `${API_PATHS.providers}/${id()}`),
			(body) => providerSchema.parse(body),
		);
		const entry = held(resource);
		this.open.add(entry);
		inject(DestroyRef).onDestroy(() => {
			this.open.delete(entry);
		});
		return resource;
	}

	/** Loads the list and every open provider again, after a change elsewhere or a stale answer. */
	public reload(): void {
		for (const { reload } of [this.list, ...this.open]) reload();
	}

	/**
	 * Reads the state of a provider now, beside the resources: for a form that keeps its values until
	 * the person asks for it.
	 *
	 * @param id - The id of the provider.
	 * @returns The provider, or the code of the refusal.
	 */
	public async latest(id: string): Promise<ApiResult<Provider>> {
		const sent = await this.ask(this.http.get(`${API_PATHS.providers}/${id}`));
		if (!sent.ok) return sent;
		const parsed = providerSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
	}

	/**
	 * Creates a provider. When the answer is lost, it may exist all the same: everything is loaded
	 * again, so that the form can point it out.
	 *
	 * @param input - The provider.
	 * @returns Its id, or the code of the refusal.
	 */
	public async create(input: Readonly<ProviderInput>): Promise<ApiResult<CreatedResponse>> {
		const sent = await this.send(this.http.post(API_PATHS.providers, input));
		if (!sent.ok) {
			if (sent.error === 'request_failed') this.reload();
			return sent;
		}
		const parsed = createdResponseSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
	}

	/**
	 * Saves a provider as a whole.
	 *
	 * @param id - The id of the provider.
	 * @param input - Everything it has now, and the revision the change is based on.
	 * @returns Success, or the code of the refusal.
	 */
	public async update(id: string, input: Readonly<UpdateProviderRequest>): Promise<ApiResult> {
		return this.change(this.http.put(`${API_PATHS.providers}/${id}`, input));
	}

	public async archive(id: string): Promise<ApiResult> {
		return this.change(this.http.post(`${API_PATHS.providers}/${id}/archive`, null));
	}

	public async restore(id: string): Promise<ApiResult> {
		return this.change(this.http.post(`${API_PATHS.providers}/${id}/restore`, null));
	}

	public async remove(id: string): Promise<ApiResult> {
		return this.change(this.http.delete(`${API_PATHS.providers}/${id}`));
	}

	/**
	 * A read for the signed-in account. The request is a new one for each account, so the resource
	 * drops the answer of the one before; without the permission, it asks nothing.
	 *
	 * @param url - The address; it may read signals.
	 * @param parse - The check of the answer.
	 * @returns The resource.
	 */
	private resource<T>(
		url: () => string | undefined,
		parse: (body: unknown) => T,
	): HttpResourceRef<T | undefined> {
		const request = computed(() => {
			const address = this.account() === null ? undefined : url();
			return address === undefined ? undefined : { url: address };
		});
		return httpResource<T>(() => request(), { parse });
	}

	/**
	 * A change without an answer body (204).
	 *
	 * @param request - The request.
	 * @returns Success, or the code of the refusal.
	 */
	private async change(request: Observable<unknown>): Promise<ApiResult> {
		const sent = await this.send(request);
		return sent.ok ? { ok: true, value: undefined } : sent;
	}

	/**
	 * Sends a change and loads everything again after a success.
	 *
	 * @param request - The request.
	 * @returns The unchecked body, or the code of the refusal.
	 */
	private async send(request: Observable<unknown>): Promise<ApiResult<unknown>> {
		const sent = await this.ask(request);
		if (sent.ok) this.reload();
		return sent;
	}

	/**
	 * Sends a request. After a 403 everything loaded goes away at once and is asked for again: the
	 * person may have lost the permission.
	 *
	 * @param request - The request.
	 * @returns The unchecked body, or the code of the refusal.
	 */
	private async ask(request: Observable<unknown>): Promise<ApiResult<unknown>> {
		const sent = await sendRequest(request);
		if (!sent.ok && sent.error === 'forbidden') {
			for (const { drop } of [this.list, ...this.open]) drop();
			this.reload();
		}
		return sent;
	}
}
