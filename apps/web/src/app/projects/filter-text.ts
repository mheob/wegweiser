/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	type FieldType,
	formatCents,
	formatDecimal,
	intlTag,
	type ListField,
	type ListValue,
	type Locale,
	type ProjectDetail,
} from '@wegweiser/shared';

import { formatDue } from '#/tasks/due-date';
import { fieldOf, shownValue } from '#/tasks/field-display';
import type { FieldFilter } from '#/tasks/field-filter';
import type { Shown } from '#/tasks/field-sort';

/** What a field can be filtered by: an option, a person or a company. */
interface FieldChoice {
	readonly id: string;
	/** Why it can no longer be chosen on a task. */
	readonly mark: string | null;
	readonly text: string;
}

/**
 * @param field - A field of people or companies.
 * @param values - What a task or sub-task has in the fields.
 * @param shown - The language shown.
 * @returns Who it has in this one; empty without anybody, and for a field of another type.
 */
function namedIn(field: ListField, values: readonly ListValue[], shown: Shown): FieldChoice[] {
	const own = fieldOf(field, values);
	if ((own.type !== 'person' && own.type !== 'provider') || own.value === null) return [];
	const { mark, text } = shownValue(own, shown.t, shown.locale);
	return [{ id: own.value.id, mark, text: text ?? '' }];
}

/**
 * @param field - A field of the project.
 * @param project - The project.
 * @param shown - The language shown.
 * @returns The options of the field in their order, or the people or companies that its tasks and
 *   sub-tasks have in it, by name; none for another type.
 */
function choicesOf(field: ListField, project: ProjectDetail, shown: Shown): FieldChoice[] {
	if (field.type === 'choice') {
		return field.options.map(({ id, name }) => ({ id, mark: null, text: name }));
	}
	const named = project.tasks
		.flatMap(({ subtaskValues, values }) => [values, ...subtaskValues.map((sub) => sub.values)])
		.flatMap((values) => namedIn(field, values, shown));
	const distinct = new Map(named.map((choice) => [choice.id, choice]));
	const collator = new Intl.Collator(intlTag(shown.locale));
	// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
	return [...distinct.values()].sort((a, b) => collator.compare(a.text, b.text));
}

/**
 * @param type - The type of a field.
 * @param count - How many people or companies.
 * @param shown - The language shown.
 * @param shown.t - Its translator.
 * @returns Words for those that no task has any more: their names are not known.
 */
function goneText(type: FieldType, count: number, { t }: Shown): string {
	return t(type === 'person' ? 'tasks.filter.gonePeople' : 'tasks.filter.goneCompanies', { count });
}

/**
 * @param type - The type of the field.
 * @param limit - A limit of a range.
 * @param locale - The language shown.
 * @returns It as the values of the field are shown.
 */
function limitText(type: FieldType, limit: number | string, locale: Locale): string {
	if (typeof limit === 'number') return formatCents(limit, locale);
	return type === 'date' ? formatDue(limit, locale) : formatDecimal(limit, locale);
}

/**
 * @param field - The field of the filter.
 * @param ids - The ids it looks for.
 * @param project - The project.
 * @param shown - The language shown.
 * @returns Their names.
 */
// oxlint-disable-next-line max-params -- the filter, where its names are, and the language
function namesText(
	field: ListField,
	ids: readonly string[],
	project: ProjectDetail,
	shown: Shown,
): string {
	const names = choicesOf(field, project, shown)
		.filter(({ id }) => ids.includes(id))
		.map(({ text }) => text);
	const gone = ids.length - names.length;
	const all = gone === 0 ? names : [...names, goneText(field.type, gone, shown)];
	return new Intl.ListFormat(intlTag(shown.locale), { type: 'disjunction' }).format(all);
}

function rangeText(
	type: FieldType,
	range: Extract<FieldFilter, { kind: 'range' }>,
	{ locale, t }: Shown,
): string {
	const from = range.from === null ? null : limitText(type, range.from, locale);
	const to = range.to === null ? null : limitText(type, range.to, locale);
	if (from === null) return t('tasks.filter.atMost', { to: to ?? '' });
	return to === null
		? t('tasks.filter.atLeast', { from })
		: t('tasks.filter.between', { from, to });
}

/**
 * @param field - The field of the filter.
 * @param filter - An active filter.
 * @param project - The project, which has the names of people and companies.
 * @param shown - The language shown.
 * @returns The field and its condition in words.
 */
// oxlint-disable-next-line max-params -- the filter, where its names are, and the language
function filterText(
	field: ListField,
	filter: FieldFilter,
	project: ProjectDetail,
	shown: Shown,
): string {
	const { t } = shown;
	const conditionOf = (): string => {
		if (filter.kind === 'empty') return t('tasks.filter.emptyText');
		if (filter.kind === 'trade') return t('tasks.filter.tradeText', { trade: filter.trade });
		if (filter.kind === 'contains') return t('tasks.filter.containsText', { text: filter.text });
		if (filter.kind === 'range') return rangeText(field.type, filter, shown);
		return namesText(field, filter.ids, project, shown);
	};
	return t('tasks.filter.entry', { condition: conditionOf(), field: field.name });
}

export type { FieldChoice };
export { choicesOf, filterText, goneText };
