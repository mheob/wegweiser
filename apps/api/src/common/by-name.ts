import type { PersonRef } from '@wegweiser/shared';

// German order, so that "Ä" sorts with "A" and case does not matter.
const BY_NAME = new Intl.Collator('de-DE');

/**
 * @param people - People as projects and tasks show them.
 * @param personOf - The person of an entry.
 * @returns Them by name in German order; anonymized ones first.
 */
function byName<T>(people: readonly T[], personOf: (entry: T) => Readonly<PersonRef>): T[] {
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `T` is the caller's
	return people.toSorted((a, b) => BY_NAME.compare(personOf(a).name ?? '', personOf(b).name ?? ''));
}

export { BY_NAME, byName };
