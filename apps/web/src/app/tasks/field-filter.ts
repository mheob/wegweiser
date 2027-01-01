/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	compareDecimals,
	type FieldType,
	type ListedTask,
	type ListField,
	type ListValue,
	type SubtaskValues,
} from '@wegweiser/shared';

import { folded } from '#/i18n/folded';

/** What a field must hold. */
type FieldFilter =
	| { readonly kind: 'empty' }
	/** The ids of options, people or companies. */
	| { readonly kind: 'oneOf'; readonly ids: readonly string[] }
	| { readonly kind: 'trade'; readonly trade: string }
	| { readonly kind: 'contains'; readonly text: string }
	/**
	 * Both included, at least one is set: cents as a number, a number in the form of `decimalSchema`,
	 * a date as ISO.
	 */
	| {
			readonly kind: 'range';
			readonly from: number | string | null;
			readonly to: number | string | null;
	  };

/** By the id of the field. */
type Filters = ReadonlyMap<string, FieldFilter>;

/** The ids of the companies of a trade; null while they are not known. */
type CompaniesOfTrade = (trade: string) => ReadonlySet<string> | null;

interface Match {
	/** Whether the task itself matches. */
	readonly own: boolean;
	/** Its sub-tasks that match; only when the task itself does not. */
	readonly subtasks: readonly SubtaskValues[];
}

/** What a value is compared with, besides the filter. */
interface Context {
	readonly companies: CompaniesOfTrade;
	/** The BCP 47 tag of the language. */
	readonly tag: string;
}

/** The kinds that fit each type, besides `empty`, which fits all. */
const KINDS: Readonly<Record<FieldType, readonly FieldFilter['kind'][]>> = {
	amount: ['range'],
	choice: ['oneOf'],
	date: ['range'],
	number: ['range'],
	person: ['oneOf'],
	provider: ['oneOf', 'trade'],
	text: ['contains'],
};

/**
 * @param filter - A filter.
 * @returns Whether it asks for nothing. It would still hide the tasks without a value.
 */
function isBlank(filter: FieldFilter): boolean {
	if (filter.kind === 'contains') return filter.text.trim() === '';
	return filter.kind === 'range' && filter.from === null && filter.to === null;
}

/**
 * @param filter - A filter.
 * @param field - Its field, undefined once it is gone.
 * @param canFilterTrades - Whether the person may filter by trade.
 * @returns What of the filter still applies, null for nothing.
 */
function activeFilter(
	filter: FieldFilter,
	field: ListField | undefined,
	canFilterTrades: boolean,
): FieldFilter | null {
	if (field === undefined) return null;
	if (filter.kind === 'empty') return filter;
	if (!KINDS[field.type].includes(filter.kind) || isBlank(filter)) return null;
	if (filter.kind === 'trade') return canFilterTrades ? filter : null;
	if (filter.kind !== 'oneOf') return filter;
	const ids =
		field.type === 'choice'
			? filter.ids.filter((id) => field.options.some((option) => option.id === id))
			: filter.ids;
	return ids.length === 0 ? null : { ids, kind: 'oneOf' };
}

/**
 * What no longer exists, or is no longer allowed, must not hide tasks.
 *
 * @param filters - What the person chose.
 * @param fields - The fields of the project.
 * @param canFilterTrades - Whether the person may filter by trade.
 * @returns The filters that apply, in the same order.
 */
function activeFilters(
	filters: Filters,
	fields: readonly ListField[],
	canFilterTrades: boolean,
): Filters {
	const active = new Map<string, FieldFilter>();
	for (const [id, chosen] of filters) {
		const field = fields.find((present) => present.id === id);
		const filter = activeFilter(chosen, field, canFilterTrades);
		if (filter !== null) active.set(id, filter);
	}
	return active;
}

/**
 * @param own - A value.
 * @param limit - A limit of a range for its type.
 * @returns Less than 0 when the value is smaller, more than 0 when it is larger, 0 when equal; null
 *   for a type without ranges.
 */
function compareWithLimit(own: ListValue, limit: number | string): number | null {
	if (own.type === 'amount') return own.value - Number(limit);
	if (own.type === 'number') return compareDecimals(own.value, String(limit));
	return own.type === 'date' ? own.value.localeCompare(String(limit)) : null;
}

/**
 * @param own - A value.
 * @param range - The limits.
 * @param range.from - The smallest that matches, null for none.
 * @param range.to - The largest that matches, null for none.
 * @returns Whether it lies between them or on one of them.
 */
function isWithin(own: ListValue, { from, to }: Extract<FieldFilter, { kind: 'range' }>): boolean {
	const fromLimit = from === null ? 0 : compareWithLimit(own, from);
	const toLimit = to === null ? 0 : compareWithLimit(own, to);
	return fromLimit !== null && toLimit !== null && fromLimit >= 0 && toLimit <= 0;
}

/**
 * @param own - A value.
 * @param ids - Ids of options, people or companies.
 * @returns Whether it is one of them.
 */
function isOneOf(own: ListValue, ids: readonly string[]): boolean {
	if (own.type === 'person' || own.type === 'provider') return ids.includes(own.value.id);
	return own.type === 'choice' && ids.includes(own.value);
}

/**
 * @param own - The value of a task or sub-task in the field of the filter, if it has one.
 * @param filter - The filter.
 * @param context - What it is compared with.
 * @param context.companies - The companies of a trade.
 * @param context.tag - The BCP 47 tag of the language.
 * @returns Whether it matches.
 */
function matchesFilter(
	own: ListValue | undefined,
	filter: FieldFilter,
	{ companies, tag }: Context,
): boolean {
	if (filter.kind === 'empty') return own === undefined;
	if (filter.kind === 'trade') {
		const ids = companies(filter.trade);
		// Not known yet: better a task too many than one hidden without reason.
		return ids === null || (own?.type === 'provider' && ids.has(own.value.id));
	}
	if (own === undefined) return false;
	if (filter.kind === 'oneOf') return isOneOf(own, filter.ids);
	if (filter.kind === 'range') return isWithin(own, filter);
	return own.type === 'text' && folded(own.value, tag).includes(folded(filter.text.trim(), tag));
}

/**
 * @param task - What a task and its sub-tasks have in the fields.
 * @param filters - The active filters; all must match on the same task or sub-task.
 * @param tag - The BCP 47 tag texts are compared in.
 * @param companies - The companies of a trade.
 * @returns What matches, null for nothing.
 */
// oxlint-disable-next-line max-params -- the task, the filters, and the two things they depend on
function matchOf(
	task: Pick<ListedTask, 'subtaskValues' | 'values'>,
	filters: Filters,
	tag: string,
	companies: CompaniesOfTrade,
): Match | null {
	const all = [...filters];
	const matches = (values: readonly ListValue[]): boolean =>
		all.every(([id, filter]) =>
			matchesFilter(
				values.find(({ field }) => field === id),
				filter,
				{ companies, tag },
			),
		);
	if (matches(task.values)) return { own: true, subtasks: [] };
	// "Empty" is about the task: its sub-tasks rarely have a value and would all be found.
	if (all.some(([, { kind }]) => kind === 'empty')) return null;
	const subtasks = task.subtaskValues.filter(({ values }) => matches(values));
	return subtasks.length === 0 ? null : { own: false, subtasks };
}

export type { CompaniesOfTrade, FieldFilter, Filters, Match };
export { activeFilters, matchOf };
