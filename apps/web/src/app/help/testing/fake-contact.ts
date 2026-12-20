import { HttpResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import type { EnvironmentProviders } from '@angular/core';
import { throwError, of } from 'rxjs';

/**
 * Answers the contact and identity requests of the help pages in a story, without a server.
 *
 * @param answer - The address both routes return, or `null` for a failing server.
 * @returns A provider for `applicationConfig`.
 */
export function provideFakeContact(answer: string | null): EnvironmentProviders {
	return provideHttpClient(
		withInterceptors([
			() =>
				answer === null
					? throwError(() => new Error('unavailable'))
					: of(
							new HttpResponse({
								body: { address: 'Musterstraße 1, 12345 Musterstadt', contactEmail: answer },
							}),
						),
		]),
	);
}
