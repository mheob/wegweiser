/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { compareDecimals, type FieldType, type ListField, type Locale } from '@wegweiser/shared';

import type { FieldFilter } from '#/tasks/field-filter';
import { type FieldEntry, inputText, isWritten, readTyped } from '#/tasks/field-input';

/** What a person set in the form for one field. What does not fit its type stays as it was. */
interface Draft {
	/** Whether a company is looked for by itself or by its trade. */
	readonly by: 'trade' | 'value';
	readonly empty: boolean;
	readonly from: FieldEntry;
	readonly ids: readonly string[];
	/** Every id that was ever in `ids`: it stays on offer when no task has it any more. */
	readonly known: readonly string[];
	readonly text: string;
	readonly to: FieldEntry;
	readonly trade: string;
}

/** Where something is wrong; `ids` are the boxes. */
type Place = 'field' | 'from' | 'ids' | 'text' | 'to' | 'trade';

interface Problem {
	readonly at: Place;
	/** `invalid` is about what is typed there, `order` about a start after the end. */
	readonly code: 'choose' | 'field' | 'invalid' | 'order' | 'range' | 'text' | 'trade';
}

/** A filter, or why there is none. */
interface Reading {
	readonly filter: FieldFilter | null;
	readonly problems: readonly Problem[];
}

/** A limit as a filter has it. */
type Limit = number | string | null;

const DATE = /^\d{4}-\d{2}-\d{2}$/u;

const refused = (...problems: readonly Problem[]): Reading => ({ filter: null, problems });

/**
 * @param field - A field of the project.
 * @param filter - The filter it has.
 * @param locale - The language shown.
 * @returns What the form shows for it.
 */
function draftOf(field: ListField, filter: FieldFilter | undefined, locale: Locale): Draft {
	const limit = (value: Limit): FieldEntry => ({
		text: inputText(field.type, value, locale),
		value,
	});
	const ids = filter?.kind === 'oneOf' ? filter.ids : [];
	return {
		by: filter?.kind === 'trade' ? 'trade' : 'value',
		empty: filter?.kind === 'empty',
		from: limit(filter?.kind === 'range' ? filter.from : null),
		ids,
		known: ids,
		text: filter?.kind === 'contains' ? filter.text : '',
		to: limit(filter?.kind === 'range' ? filter.to : null),
		trade: filter?.kind === 'trade' ? filter.trade : '',
	};
}

/**
 * @param type - The type of the field.
 * @param entry - What is in a control.
 * @param locale - The language shown.
 * @returns What it means, undefined while that is unclear. An unclear number can be clear in the
 *   language the person has changed to.
 */
function limitOf(type: FieldType, entry: FieldEntry, locale: Locale): Limit | undefined {
	// A date control takes years of up to six digits.
	if (type === 'date' && entry.value !== null && !DATE.test(entry.text)) return undefined;
	return entry.value === undefined && isWritten(type)
		? readTyped(type, entry.text, locale).value
		: entry.value;
}

/**
 * @param type - The type of the field.
 * @param from - The start.
 * @param to - The end.
 * @returns Whether the start is after the end.
 */
function isAfter(type: FieldType, from: number | string, to: number | string): boolean {
	if (typeof from === 'number' && typeof to === 'number') return from > to;
	if (type === 'number') return compareDecimals(String(from), String(to)) > 0;
	return String(from) > String(to);
}

function rangeOf(type: FieldType, draft: Draft, locale: Locale): Reading {
	const from = limitOf(type, draft.from, locale);
	const to = limitOf(type, draft.to, locale);
	if (from === undefined || to === undefined) {
		const invalid = (at: 'from' | 'to', limit: Limit | undefined): Problem[] =>
			limit === undefined ? [{ at, code: 'invalid' }] : [];
		return refused(...invalid('from', from), ...invalid('to', to));
	}
	if (from === null && to === null) return refused({ at: 'from', code: 'range' });
	if (from !== null && to !== null && isAfter(type, from, to)) {
		return refused({ at: 'to', code: 'order' });
	}
	return { filter: { from, kind: 'range', to }, problems: [] };
}

function choiceOf(field: ListField, draft: Draft): Reading {
	// An option may have been deleted meanwhile. Who no longer occurs in the project can come back.
	const ids =
		field.type === 'choice'
			? draft.ids.filter((id) => field.options.some((option) => option.id === id))
			: draft.ids;
	return ids.length === 0
		? refused({ at: 'ids', code: 'choose' })
		: { filter: { ids, kind: 'oneOf' }, problems: [] };
}

/**
 * @param field - The field.
 * @param draft - What the person set for it.
 * @param locale - The language shown.
 * @returns The filter, or what is wrong.
 */
function filterOf(field: ListField, draft: Draft, locale: Locale): Reading {
	if (draft.empty) return { filter: { kind: 'empty' }, problems: [] };
	if (field.type === 'text') {
		const text = draft.text.trim();
		return text === ''
			? refused({ at: 'text', code: 'text' })
			: { filter: { kind: 'contains', text }, problems: [] };
	}
	if (field.type === 'provider' && draft.by === 'trade') {
		return draft.trade === ''
			? refused({ at: 'trade', code: 'trade' })
			: { filter: { kind: 'trade', trade: draft.trade }, problems: [] };
	}
	return field.type === 'choice' || field.type === 'person' || field.type === 'provider'
		? choiceOf(field, draft)
		: rangeOf(field.type, draft, locale);
}

export type { Draft, Place, Problem };
export { draftOf, filterOf };
