/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import type { ListField, Locale } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { type Draft, draftOf, filterOf, type Problem } from '#/projects/filter-draft';
import type { FieldFilter } from '#/tasks/field-filter';
import { readTyped } from '#/tasks/field-input';
import { FIELDS } from '#/tasks/testing/example-fields';

const empty = (field: ListField): Draft => draftOf(field, undefined, 'de');

const limits = (
	type: 'amount' | 'number',
	[from, to]: readonly [string, string],
	locale: Locale = 'de',
): Draft => ({
	...empty(FIELDS[type]),
	from: readTyped(type, from, locale),
	to: readTyped(type, to, locale),
});

const day = (text: string): Draft['from'] => ({ text, value: text });

describe(filterOf, () => {
	it.each<{ readonly field: ListField; readonly filter: FieldFilter }>([
		{ field: FIELDS.text, filter: { kind: 'empty' } },
		{ field: FIELDS.text, filter: { kind: 'contains', text: 'Keller' } },
		{ field: FIELDS.choice, filter: { ids: ['o-paid', 'o-open'], kind: 'oneOf' } },
		{ field: FIELDS.person, filter: { ids: ['p-gone'], kind: 'oneOf' } },
		{ field: FIELDS.provider, filter: { kind: 'trade', trade: 'Dach' } },
		{ field: FIELDS.amount, filter: { from: 123_456, kind: 'range', to: null } },
		{ field: FIELDS.number, filter: { from: '-1.5', kind: 'range', to: '123456789012.123456' } },
		{ field: FIELDS.date, filter: { from: null, kind: 'range', to: '2027-02-01' } },
	])('reads back the filter it was given: $filter.kind of $field.type', ({ field, filter }) => {
		expect(filterOf(field, draftOf(field, filter, 'de'), 'de')).toStrictEqual({
			filter,
			problems: [],
		});
	});

	it.each([
		{ locale: 'de', texts: ['1.000', '1.000,5'], want: ['1000', '1000.5'] },
		{ locale: 'de', texts: ['12,5', ''], want: ['12.5', null] },
		{ locale: 'en', texts: ['', '12.5'], want: [null, '12.5'] },
	] as const)('reads $texts in $locale as the field of a task', ({ locale, texts, want }) => {
		const [from, to] = want;

		expect(filterOf(FIELDS.number, limits('number', texts, locale), locale).filter).toStrictEqual({
			from,
			kind: 'range',
			to,
		});
	});

	it.each<{
		readonly draft: Draft;
		readonly field: ListField;
		readonly name: string;
		readonly problems: readonly Problem[];
	}>([
		{
			draft: limits('number', ['12.5', 'viel']),
			field: FIELDS.number,
			name: 'two unclear numbers',
			problems: [
				{ at: 'from', code: 'invalid' },
				{ at: 'to', code: 'invalid' },
			],
		},
		{
			draft: limits('number', ['', ' ']),
			field: FIELDS.number,
			name: 'no limit',
			problems: [{ at: 'from', code: 'range' }],
		},
		{
			draft: limits('number', ['123456789012,123457', '123456789012,123456']),
			field: FIELDS.number,
			name: 'a start after the end in the last digit',
			problems: [{ at: 'to', code: 'order' }],
		},
		{
			draft: limits('amount', ['100', '99,99']),
			field: FIELDS.amount,
			name: 'an amount after the end',
			problems: [{ at: 'to', code: 'order' }],
		},
		{
			draft: { ...empty(FIELDS.date), from: day('2027-02-01'), to: day('2027-01-31') },
			field: FIELDS.date,
			name: 'a day after the end',
			problems: [{ at: 'to', code: 'order' }],
		},
		{
			draft: { ...empty(FIELDS.date), from: { text: '', value: undefined } },
			field: FIELDS.date,
			name: 'an incomplete date',
			problems: [{ at: 'from', code: 'invalid' }],
		},
		{
			draft: { ...empty(FIELDS.text), text: '  ' },
			field: FIELDS.text,
			name: 'a blank text',
			problems: [{ at: 'text', code: 'text' }],
		},
		{
			draft: empty(FIELDS.choice),
			field: FIELDS.choice,
			name: 'no option',
			problems: [{ at: 'ids', code: 'choose' }],
		},
		{
			draft: { ...empty(FIELDS.choice), ids: ['o-deleted'] },
			field: FIELDS.choice,
			name: 'only a deleted option',
			problems: [{ at: 'ids', code: 'choose' }],
		},
		{
			draft: { ...empty(FIELDS.provider), by: 'trade' },
			field: FIELDS.provider,
			name: 'no trade',
			problems: [{ at: 'trade', code: 'trade' }],
		},
	])('refuses $name', ({ draft, field, problems }) => {
		expect(filterOf(field, draft, 'de')).toStrictEqual({ filter: null, problems });
	});

	it('takes the same start and end', () => {
		const same = { ...empty(FIELDS.date), from: day('2027-02-01'), to: day('2027-02-01') };

		expect(filterOf(FIELDS.date, same, 'de').problems).toStrictEqual([]);
	});

	it('refuses a year of five digits, which no date here can have', () => {
		const typed = { ...empty(FIELDS.date), from: day('22027-02-01') };

		expect(filterOf(FIELDS.date, typed, 'de')).toStrictEqual({
			filter: null,
			problems: [{ at: 'from', code: 'invalid' }],
		});
	});

	it('reads an unclear number again in the language the person changed to', () => {
		const typed = limits('number', ['12.5', ''], 'de');

		expect(filterOf(FIELDS.number, typed, 'en').filter).toStrictEqual({
			from: '12.5',
			kind: 'range',
			to: null,
		});
	});

	it('keeps what a number meant when it was typed', () => {
		const typed = limits('number', ['1.234', ''], 'de');

		expect(filterOf(FIELDS.number, typed, 'en').filter).toMatchObject({ from: '1234' });
	});
});
