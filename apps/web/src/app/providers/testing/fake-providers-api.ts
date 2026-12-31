/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { HttpErrorResponse } from '@angular/common/http';
import type { Provider as AngularProvider } from '@angular/core';
import { signal } from '@angular/core';
import type { Provider } from '@wegweiser/shared';

import { ProvidersApi } from '#/providers/providers-api';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';

/** How the load of the list stands: on its way, or the status it failed with. */
type ListState = 'loading' | number;

/** A `ProvidersApi` for stories: the list is given. */
class FakeProvidersApi {
	public readonly providers;

	public constructor(list: Provider[], state?: ListState) {
		this.providers = {
			error: (): Error | undefined =>
				typeof state === 'number' ? new HttpErrorResponse({ status: state }) : undefined,
			hasValue: (): boolean => state === undefined,
			reload: (): boolean => true,
			value: signal({ providers: list }).asReadonly(),
		};
	}
}

/**
 * @param list - The providers the fake shows.
 * @param state - Leave it out for a list that is there.
 * @returns A provider that puts the fake in place of `ProvidersApi`.
 */
function provideProviders(
	list: Provider[] = EXAMPLE_PROVIDERS,
	state?: ListState,
): AngularProvider {
	return { provide: ProvidersApi, useFactory: () => new FakeProvidersApi(list, state) };
}

export { provideProviders };
