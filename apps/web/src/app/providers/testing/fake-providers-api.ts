/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import type { Provider as AngularProvider, Signal } from '@angular/core';
import { signal } from '@angular/core';
import type {
	CreatedResponse,
	ListedProvider,
	Provider,
	ProviderTask,
	ProviderTasksResponse,
} from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { ProvidersApi } from '#/providers/providers-api';
import {
	EXAMPLE_PROVIDER,
	EXAMPLE_PROVIDER_TASKS,
	EXAMPLE_PROVIDERS,
} from '#/providers/testing/example-providers';

/**
 * How a load stands: on its way, or the status it failed with. With `refusing` the value is there, and
 * the first change takes the permission away.
 */
type ListState = 'loading' | 'refusing' | number;

const DONE: ApiResult = { ok: true, value: undefined };

/** What the resources of the api show of themselves. */
interface FakeResource<T> {
	readonly error: () => Error | undefined;
	readonly hasValue: () => boolean;
	readonly isLoading: () => boolean;
	readonly reload: () => boolean;
	readonly value: Signal<T>;
}

/**
 * @param value - What the resource holds.
 * @param state - How its load stands; null when the value is there.
 * @returns The resource.
 */
function resource<T>(value: Signal<T>, state: Signal<ListState | null>): FakeResource<T> {
	return {
		error: (): Error | undefined => {
			const status = state();
			return typeof status === 'number' ? new HttpErrorResponse({ status }) : undefined;
		},
		hasValue: (): boolean => state() === null || state() === 'refusing',
		isLoading: (): boolean => state() === 'loading',
		reload: (): boolean => true,
		value,
	};
}

/**
 * A `ProvidersApi` for stories: the list is given, and every change of the one provider works, except
 * that one with tasks cannot be deleted.
 */
class FakeProvidersApi {
	public readonly providers;

	private readonly one = signal(EXAMPLE_PROVIDER);
	private readonly state = signal<ListState | null>(null);
	private readonly lying = signal<ProviderTasksResponse>({ tasks: EXAMPLE_PROVIDER_TASKS });
	private readonly tasksState = signal<ListState | null>(null);

	public constructor(list: ListedProvider[], state?: ListState, one: Provider = EXAMPLE_PROVIDER) {
		this.state.set(state ?? null);
		this.providers = resource(signal({ providers: list }).asReadonly(), this.state);
		this.one.set(one);
	}

	public provider(): FakeResource<Provider> {
		return resource(this.one.asReadonly(), this.state);
	}

	public tasks(): FakeResource<ProviderTasksResponse> {
		return resource(this.lying.asReadonly(), this.tasksState);
	}

	/**
	 * @param tasks - The tasks of every provider.
	 * @param state - How their load stands; leave it out for what is there.
	 * @returns The fake.
	 */
	public withTasks(tasks: ProviderTask[], state?: ListState): this {
		this.lying.set({ tasks });
		this.tasksState.set(state ?? null);
		return this;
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
		if (this.state() === 'refusing') {
			this.state.set(HttpStatusCode.Forbidden);
			return { error: 'forbidden', ok: false };
		}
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
		return this.lying().tasks.length > 0 ? { error: 'provider_in_use', ok: false } : DONE;
	}
}

/**
 * @param list - The providers the fake shows.
 * @param state - Leave it out for what is there.
 * @param one - The provider every id answers with.
 * @returns A provider that puts the fake in place of `ProvidersApi`.
 */
function provideProviders(
	list: ListedProvider[] = EXAMPLE_PROVIDERS,
	state?: ListState,
	one?: Provider,
): AngularProvider {
	return {
		provide: ProvidersApi,
		useFactory: () => new FakeProvidersApi(list, state, one),
	};
}

/**
 * @param tasks - The tasks of every provider.
 * @param state - How their load stands; leave it out for what is there.
 * @returns As `provideProviders`, with these tasks.
 */
function provideProviderTasks(
	tasks: ProviderTask[] = EXAMPLE_PROVIDER_TASKS,
	state?: ListState,
): AngularProvider {
	return {
		provide: ProvidersApi,
		useFactory: () => new FakeProvidersApi(EXAMPLE_PROVIDERS).withTasks(tasks, state),
	};
}

export { provideProviders, provideProviderTasks };
