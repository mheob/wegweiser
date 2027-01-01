/* oxlint-disable typescript/prefer-readonly-parameter-types -- an Angular resource is mutable */
import { HttpErrorResponse, type HttpResourceRef, HttpStatusCode } from '@angular/common/http';
import { computed, effect, type Signal, signal, untracked } from '@angular/core';

/** How to load a resource again. */
interface Reloader {
	/** Asks for a load. */
	readonly reload: () => void;
	/** Whether a load is asked for or on its way: what is shown may be older than the last change. */
	readonly waiting: Signal<boolean>;
}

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
 * @returns How to ask, and whether the answer is there.
 */
export function reloader(resource: HttpResourceRef<unknown>): Reloader {
	const stale = signal(false);
	effect(() => {
		if (!stale() || resource.isLoading()) return;
		stale.set(false);
		untracked(() => {
			if (!isGone(resource.error())) resource.reload();
		});
	});
	return {
		reload: () => {
			stale.set(true);
		},
		waiting: computed(() => stale() || resource.isLoading()),
	};
}
