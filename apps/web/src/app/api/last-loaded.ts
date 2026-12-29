/* oxlint-disable typescript/prefer-readonly-parameter-types -- what a resource holds is mutable */
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { linkedSignal, type Signal } from '@angular/core';

/** What the API answers for an id that is nothing of this person, or no id at all. */
const MISSING: ReadonlySet<number> = new Set([HttpStatusCode.BadRequest, HttpStatusCode.NotFound]);

/**
 * @param error - What a resource failed with.
 * @returns Whether the server says that there is no such thing for this person.
 */
const isMissing = (error: unknown): boolean =>
	error instanceof HttpErrorResponse && MISSING.has(error.status);

/** What `lastLoaded` reads of a resource. */
interface Loadable<T> {
	readonly hasValue: () => boolean;
	readonly value: () => T | undefined;
}

/** What decides which value may be shown. */
interface Loaded<T> {
	readonly key: string;
	readonly missing: boolean;
	readonly value: T | undefined;
}

/**
 * What a resource loaded last. It stays through a failed load, such as offline, and while another
 * one is on its way.
 *
 * @param resource - The resource.
 * @param key - What the value belongs to, the account at least: nothing outlives a change of it.
 * @param missing - Whether the server says that there is nothing for this person: then nothing is
 *   shown.
 * @returns The value, `undefined` without one.
 */
function lastLoaded<T>(
	resource: Loadable<T>,
	key: () => string,
	missing: () => boolean = () => false,
): Signal<T | undefined> {
	return linkedSignal<Loaded<T>, T | undefined>({
		computation: (loaded, previous) => {
			const earlier = previous?.source.key === loaded.key ? previous.value : undefined;
			return loaded.missing ? undefined : (loaded.value ?? earlier);
		},
		source: () => ({
			key: key(),
			missing: missing(),
			value: resource.hasValue() ? resource.value() : undefined,
		}),
	}).asReadonly();
}

export { isMissing, lastLoaded };
