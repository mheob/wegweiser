/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	compareDecimals,
	type FieldType,
	intlTag,
	type ListedTask,
	type ListField,
	type Locale,
	type Translator,
} from '@wegweiser/shared';

import { fieldOf, shownValue } from '#/tasks/field-display';

/** What `findIndex` says. */
const NOT_FOUND = -1;

/** A sort by a field of the project. */
interface FieldSort {
	/** Its id. */
	readonly field: string;
	readonly descending: boolean;
}

/** The language shown. */
interface Shown {
	readonly t: Translator;
	readonly locale: Locale;
}

/** What a task is sorted by: cents and the place of an option as a number, the others as text. */
type SortKey = number | string;

/**
 * @param task - A task.
 * @param field - A field of the project.
 * @param shown - The language shown.
 * @returns What its own value is sorted by, null without one.
 */
function keyOf(task: ListedTask, field: ListField, shown: Shown): SortKey | null {
	const own = fieldOf(field, task.values);
	if (own.type === 'person' || own.type === 'provider') {
		return shownValue(own, shown.t, shown.locale).text;
	}
	if (own.type !== 'choice') return own.value;
	const place = own.options.findIndex(({ id }) => id === own.value);
	return place === NOT_FOUND ? null : place;
}

/**
 * @param type - The type of the field.
 * @param tag - The BCP 47 tag texts are compared in.
 * @returns How two keys of that type compare.
 */
function comparing(type: FieldType, tag: string): (a: SortKey, b: SortKey) => number {
	const collator = new Intl.Collator(tag);
	return (a, b) => {
		if (typeof a === 'number' && typeof b === 'number') return a - b;
		const compare = type === 'number' ? compareDecimals : collator.compare;
		return compare(String(a), String(b));
	};
}

/**
 * @param tasks - Tasks in the order of the project.
 * @param field - The field to sort by.
 * @param descending - Whether the largest comes first.
 * @param shown - The language shown.
 * @returns A sorted copy. Tasks without a value come last in both directions; equal ones keep the
 *   order of the project.
 */
// oxlint-disable-next-line max-params -- the tasks, the two parts of the sort, and the language
function sortByField(
	tasks: readonly ListedTask[],
	field: ListField,
	descending: boolean,
	shown: Shown,
): ListedTask[] {
	const compare = comparing(field.type, intlTag(shown.locale));
	const keyed = tasks.map((task) => ({ key: keyOf(task, field, shown), task }));
	const filled = keyed.flatMap(({ key, task }) => (key === null ? [] : [{ key, task }]));
	const empty = keyed.filter(({ key }) => key === null);
	// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
	filled.sort((a, b) => (descending ? compare(b.key, a.key) : compare(a.key, b.key)));
	return [...filled, ...empty].map(({ task }) => task);
}

export type { FieldSort, Shown };
export { sortByField };
