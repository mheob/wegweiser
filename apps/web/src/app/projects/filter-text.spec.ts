/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	germanTranslator,
	getTranslator,
	type ListField,
	type Locale,
	type SubtaskValues,
} from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { choicesOf, filterText } from '#/projects/filter-text';
import { exampleListedTask } from '#/projects/testing/example-project';
import { ALL_FIELDS, projectWith } from '#/projects/testing/fields-project';
import type { FieldFilter } from '#/tasks/field-filter';
import { FIELDS, valueOf } from '#/tasks/testing/example-fields';

const PROJECT = projectWith(...ALL_FIELDS);
const SHOWN = { locale: 'de', t: germanTranslator } as const;

const oneOf = (...ids: readonly string[]): FieldFilter => ({ ids, kind: 'oneOf' });
const range = (from: number | string | null, to: number | string | null): FieldFilter => ({
	from,
	kind: 'range',
	to,
});

async function textIn(locale: Locale, field: ListField, filter: FieldFilter): Promise<string> {
	const text = filterText(field, filter, PROJECT, { locale, t: await getTranslator(locale) });
	return text.replaceAll('\u00A0', ' ');
}

const subtask = (id: string, name: string): SubtaskValues => ({
	completedAt: null,
	id,
	name: id,
	values: [valueOf.person(id, name)],
});

describe(filterText, () => {
	it.each([
		{ field: FIELDS.text, filter: { kind: 'empty' }, want: 'Ort: ohne Angabe' },
		{
			field: FIELDS.text,
			filter: { kind: 'contains', text: 'Keller' },
			want: 'Ort: enthält „Keller“',
		},
		{ field: FIELDS.amount, filter: range(10_000, null), want: 'Kosten: ab 100,00 €' },
		{ field: FIELDS.amount, filter: range(null, 0), want: 'Kosten: bis 0,00 €' },
		{
			field: FIELDS.number,
			filter: range('9.5', '1000'),
			want: 'Zählerstand: 9,5 bis 1.000',
		},
		{ field: FIELDS.date, filter: range('2027-02-01', null), want: 'Termin: ab 01.02.2027' },
		{
			field: FIELDS.choice,
			filter: oneOf('o-paid', 'o-open', 'o-ordered'),
			want: 'Stand: Offen, Beauftragt oder Bezahlt',
		},
		{
			field: FIELDS.provider,
			filter: oneOf('c-garden', 'c-roof'),
			want: 'Firma: Beispiel Dachbau oder Muster Gartenbau',
		},
		{
			field: FIELDS.provider,
			filter: { kind: 'trade', trade: 'Dach' },
			want: 'Firma: Gewerk Dach',
		},
		{
			field: FIELDS.provider,
			filter: oneOf('c-gone', 'c-roof'),
			want: 'Firma: Beispiel Dachbau oder eine Firma, die hier nicht mehr vorkommt',
		},
		{
			field: FIELDS.person,
			filter: oneOf('p-gone', 'p-away'),
			want: 'Ansprechperson: 2 Personen, die hier nicht mehr vorkommen',
		},
	] as const)('says "$want"', async ({ field, filter, want }) => {
		await expect(textIn('de', field, filter)).resolves.toBe(want);
	});

	it('follows the language', async () => {
		await expect(textIn('en', FIELDS.amount, range(123_456, null))).resolves.toBe(
			'Kosten: from €1,234.56',
		);
		await expect(textIn('en', FIELDS.provider, oneOf('c-garden', 'c-roof'))).resolves.toBe(
			'Firma: Beispiel Dachbau or Muster Gartenbau',
		);
	});
});

describe(choicesOf, () => {
	it('offers who occurs in the field on a task or sub-task, by name and once', () => {
		const subtaskValues = [subtask('p-paula', 'Paula Probe'), subtask('p-max', 'Max Muster')];
		const parent = { ...exampleListedTask('parent', 'parent'), subtaskValues };
		const project = { ...PROJECT, tasks: [parent, ...PROJECT.tasks] };

		expect(choicesOf(FIELDS.person, project, SHOWN).map(({ text }) => text)).toStrictEqual([
			'Anna Beispiel',
			'Erika Beispiel',
			'Max Muster',
			'Paula Probe',
		]);
	});

	it('marks a company that can no longer be chosen', () => {
		expect(choicesOf(FIELDS.provider, PROJECT, SHOWN)[0]).toStrictEqual({
			id: 'c-archived',
			mark: 'Archiviert',
			text: 'Alte Gärtnerei',
		});
	});

	it('offers options in their own order', () => {
		expect(choicesOf(FIELDS.choice, PROJECT, SHOWN).map(({ id }) => id)).toStrictEqual([
			'o-open',
			'o-ordered',
			'o-paid',
		]);
	});
});
