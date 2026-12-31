/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and shared types are mutable */
import {
	type FieldType,
	formatCents,
	formatDecimal,
	type Locale,
	MAX_DECIMALS,
	parseCents,
	parseDecimal,
	type SetFieldValueRequest,
	type TaskField,
} from '@wegweiser/shared';

import { formatDue, isUnfinished } from '#/tasks/due-date';

/** A value as the server takes it: for a choice, a person or a provider the id. */
type FieldValue = SetFieldValueRequest['value'];

/** What a person set in a field. */
interface FieldEntry {
	/** The text of the control; empty for what is chosen from a list. */
	readonly text: string;
	/**
	 * What it means, undefined while that is unclear. It is read as the person types: in another
	 * language, the same `1.234` would be another number.
	 */
	readonly value: FieldValue | undefined;
}

/** The types whose text a person writes, so that a refused one stays. */
type WrittenType = 'amount' | 'number' | 'text';

const isWritten = (type: FieldType): type is WrittenType =>
	type === 'text' || type === 'number' || type === 'amount';

/** 1,234.56 as cents and 1,234.5: both separators of a language show. */
const EXAMPLES = { amount: 123_456, number: '1234.5' } as const;

/**
 * @param type - The type of the field.
 * @param text - What is in its control.
 * @param locale - The language it is typed in.
 * @returns The text with its meaning; a blank one means none.
 */
function readTyped(type: WrittenType, text: string, locale: Locale): FieldEntry {
	const typed = text.trim();
	if (typed === '') return { text, value: null };
	if (type === 'text') return { text, value: typed };
	const value =
		type === 'amount' ? parseCents(typed, locale) : parseDecimal(typed, locale, MAX_DECIMALS);
	return { text, value: value ?? undefined };
}

/**
 * @param control - The date field, after a keystroke in it.
 * @param shown - The text it was given last.
 * @returns The date. Without a complete one the control reads as empty: the text stays then, as a new
 *   one would be written into the control and take away what is typed.
 */
function readDate(control: HTMLInputElement, shown: string): FieldEntry {
	const { value } = control;
	const text = value === '' ? shown : value;
	if (isUnfinished(control)) return { text, value: undefined };
	return { text, value: value === '' ? null : value };
}

/**
 * @param field - A field of the loaded task.
 * @returns Its value as it would be sent.
 */
function loadedValue(field: TaskField): FieldValue {
	return field.type === 'person' || field.type === 'provider'
		? (field.value?.id ?? null)
		: field.value;
}

/**
 * @param type - The type of the field.
 * @param value - A saved value.
 * @param locale - The language shown.
 * @returns The text of its control. An amount is without the `€`, which stands in the label.
 */
function inputText(type: FieldType, value: FieldValue, locale: Locale): string {
	if (value === null) return '';
	if (typeof value === 'number') return formatCents(value, locale).replace('€', '').trim();
	return type === 'number' ? formatDecimal(value, locale) : value;
}

/**
 * @param type - A type with an example.
 * @param locale - The language shown.
 * @returns A number as a person of that language would type it.
 */
function exampleOf(type: keyof typeof EXAMPLES, locale: Locale): string {
	return inputText(type, EXAMPLES[type], locale);
}

/**
 * @param type - The type of the field.
 * @param entry - What the person set and could not be saved.
 * @param locale - The language shown.
 * @returns It in their own words; empty for a choice of a list and an incomplete date.
 */
function lostText(type: FieldType, entry: FieldEntry, locale: Locale): string {
	if (isWritten(type)) return entry.text;
	return type === 'date' && typeof entry.value === 'string' ? formatDue(entry.value, locale) : '';
}

export type { FieldEntry, FieldValue };
export { exampleOf, inputText, isWritten, loadedValue, lostText, readDate, readTyped };
