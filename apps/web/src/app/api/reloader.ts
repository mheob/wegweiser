/* oxlint-disable typescript/prefer-readonly-parameter-types -- an Angular resource is mutable */
import { HttpErrorResponse, type HttpResourceRef, HttpStatusCode } from '@angular/common/http';
import { effect, signal, untracked } from '@angular/core';

/**
 * @param error - What a resource failed with.
 * @returns Whether the API answered that there is no such thing for this person.
 */
function isGone(error: unknown): boolean {
	const notFound: number = HttpStatusCode.NotFound;
	return error instanceof HttpErrorResponse && error.status === notFound;
}

/**
 * Asks a resource to load again. `reload()` does nothing while the resource loads, and the answer on
 * its way may be older than a change: the wish is kept until the resource has settled. Call it in an
 * injection context; it ends with that context.
 *
 * A resource that answered 404 is gone for good: it is not asked again, so a later failure, such as
 * offline, cannot take the place of that answer and bring back what was loaded before it.
 *
 * @param resource - The resource.
 * @returns The function that asks.
 */
function reloader(resource: HttpResourceRef<unknown>): () => void {
	const stale = signal(false);
	effect(() => {
		if (!stale() || resource.isLoading()) return;
		stale.set(false);
		untracked(() => {
			if (!isGone(resource.error())) resource.reload();
		});
	});
	return () => {
		stale.set(true);
	};
}

export { isGone, reloader };
