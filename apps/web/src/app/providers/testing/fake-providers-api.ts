/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { HttpErrorResponse } from '@angular/common/http';
import type { Provider as AngularProvider, Signal } from '@angular/core';
import { signal } from '@angular/core';
import type { CreatedResponse, Provider } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { ProvidersApi } from '#/providers/providers-api';
import { EXAMPLE_PROVIDER, EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';

/** How a load stands: on its way, or the status it failed with. */
type ListState = 'loading' | number;

const DONE: ApiResult = { ok: true, value: undefined };

/** What the resources of the api show of themselves. */
interface FakeResource<T> {
	readonly error: () => Error | undefined;
	readonly hasValue: () => boolean;
	readonly reload: () => boolean;
	readonly value: Signal<T>;
}

/**
 * @param value - What the resource holds.
 * @param state - How its load stands; without it, the value is there.
 * @returns The resource.
 */
function resource<T>(value: Signal<T>, state?: ListState): FakeResource<T> {
	return {
		error: (): Error | undefined =>
			typeof state === 'number' ? new HttpErrorResponse({ status: state }) : undefined,
		hasValue: (): boolean => state === undefined,
		reload: (): boolean => true,
		value,
	};
}

/** A `ProvidersApi` for stories: the list is given, and every change of the one provider works. */
class FakeProvidersApi {
	public readonly providers;

	private readonly one = signal(EXAMPLE_PROVIDER);

	public constructor(
		list: Provider[],
		private readonly state?: ListState,
		one: Provider = EXAMPLE_PROVIDER,
	) {
		this.providers = resource(signal({ providers: list }).asReadonly(), state);
		this.one.set(one);
	}

	public provider(): FakeResource<Provider> {
		return resource(this.one.asReadonly(), this.state);
	}

	public reload(): void {
		this.providers.reload();
	}

	public async create(): Promise<ApiResult<CreatedResponse>> {
		await Promise.resolve();
		return { ok: true, value: { id: this.one().id } };
	}

	public async latest(): Promise<ApiResult<Provider>> {
		await Promise.resolve();
		return { ok: true, value: this.one() };
	}

	public async update(_: string, input: Partial<Provider>): Promise<ApiResult> {
		await Promise.resolve();
		this.one.update((provider) => ({ ...provider, ...input }));
		return DONE;
	}

	public async archive(): Promise<ApiResult> {
		return this.update('', { archivedAt: new Date().toISOString() });
	}

	public async restore(): Promise<ApiResult> {
		return this.update('', { archivedAt: null });
	}

	public async remove(): Promise<ApiResult> {
		await Promise.resolve();
		return DONE;
	}
}

/**
 * @param list - The providers the fake shows.
 * @param state - Leave it out for what is there.
 * @param one - The provider every id answers with.
 * @returns A provider that puts the fake in place of `ProvidersApi`.
 */
function provideProviders(
	list: Provider[] = EXAMPLE_PROVIDERS,
	state?: ListState,
	one?: Provider,
): AngularProvider {
	return { provide: ProvidersApi, useFactory: () => new FakeProvidersApi(list, state, one) };
}

export { provideProviders };
