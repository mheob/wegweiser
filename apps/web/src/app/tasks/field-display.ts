/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	formatCents,
	type ListField,
	type ListValue,
	type Locale,
	type PersonRef,
	type ProviderNamesResponse,
	type TaskField,
	type Translator,
} from '@wegweiser/shared';

import { personName } from '#/people/person-name';
import { formatDue } from '#/tasks/due-date';
import { inputText } from '#/tasks/field-input';
import type { FieldOption } from '#/tasks/task-field';

/** A company as a field shows it. */
interface ShownProvider {
	readonly archived: boolean;
	readonly company: string;
	readonly id: string;
}

/** Who and what can be chosen in the project. */
interface Offered {
	readonly people: readonly PersonRef[];
	readonly providers: ProviderNamesResponse['providers'];
}

/** The value of a field for reading. */
interface ShownValue {
	/** Why it could not be chosen anew. */
	readonly mark: string | null;
	readonly provider: ShownProvider | null;
	/** Null without a value. */
	readonly text: string | null;
}

const personMark = ({ active }: PersonRef, t: Translator): string | null =>
	active ? null : t('tasks.person.inactive');

const providerMark = ({ archived }: ShownProvider, t: Translator): string | null =>
	archived ? t('providers.archived') : null;

const marked = (name: string, mark: string | null, t: Translator): string =>
	mark === null ? name : t('tasks.fields.marked', { mark, name });

/**
 * @param offered - What can be chosen.
 * @param present - What the field has.
 * @returns All of them: what the field has stays, also when it can no longer be chosen.
 */
function withPresent<T extends { readonly id: string }>(
	offered: readonly T[],
	present: T | null,
): T[] {
	const others = present === null || offered.some(({ id }) => id === present.id) ? [] : [present];
	return [...offered, ...others];
}

/**
 * @param field - A field of the loaded task.
 * @param offered - What can be chosen.
 * @returns The companies to choose from; none for a field of another type.
 */
function companiesOf(field: TaskField, offered: Offered): ShownProvider[] {
	if (field.type !== 'provider') return [];
	const names = offered.providers.map(({ company, id }) => ({ archived: false, company, id }));
	return withPresent(names, field.value);
}

/**
 * @param field - A field of the loaded task.
 * @param offered - What can be chosen.
 * @param t - The translator of the language shown.
 * @returns The options of its list; null for a field that is typed in.
 */
function optionsOf(field: TaskField, offered: Offered, t: Translator): FieldOption[] | null {
	if (field.type === 'choice') return field.options.map(({ id, name }) => ({ id, text: name }));
	if (field.type === 'person') {
		return withPresent(offered.people, field.value).map((person) => ({
			id: person.id,
			text: marked(personName(person, t), personMark(person, t), t),
		}));
	}
	if (field.type !== 'provider') return null;
	return companiesOf(field, offered).map((provider) => ({
		id: provider.id,
		text: marked(provider.company, providerMark(provider, t), t),
	}));
}

/**
 * @param field - A field of the project.
 * @param values - What a listed task or sub-task has in the fields.
 * @returns The field with its value, null without one.
 */
function fieldOf(field: ListField, values: readonly ListValue[]): TaskField {
	const { id, name, options, type } = field;
	const own = values.find((value) => value.field === id);
	if (type === 'choice') {
		return { id, name, options, type, value: own?.type === type ? own.value : null };
	}
	if (own === undefined || own.type === 'choice') return { id, name, type, value: null };
	const { field: _, ...filled } = own;
	return { id, name, ...filled };
}

/**
 * @param field - A field with a plain value.
 * @param locale - The language shown.
 * @returns The value as people read it, null without one.
 */
function plainText(
	field: Exclude<TaskField, { type: 'person' | 'provider' }>,
	locale: Locale,
): string | null {
	const { value } = field;
	if (value === null) return null;
	if (field.type === 'choice') return field.options.find(({ id }) => id === value)?.name ?? null;
	if (typeof value === 'number') return formatCents(value, locale);
	return field.type === 'date' ? formatDue(value, locale) : inputText(field.type, value, locale);
}

/**
 * @param field - A field of the loaded task.
 * @param t - The translator of the language shown.
 * @param locale - That language.
 * @returns Its value for reading.
 */
function shownValue(field: TaskField, t: Translator, locale: Locale): ShownValue {
	const none = { mark: null, provider: null, text: null };
	if (field.type === 'person') {
		const { value } = field;
		return value === null
			? none
			: { ...none, mark: personMark(value, t), text: personName(value, t) };
	}
	if (field.type === 'provider') {
		const { value } = field;
		return value === null
			? none
			: { mark: providerMark(value, t), provider: value, text: value.company };
	}
	return { ...none, text: plainText(field, locale) };
}

export type { Offered, ShownProvider, ShownValue };
export { companiesOf, fieldOf, optionsOf, shownValue };
