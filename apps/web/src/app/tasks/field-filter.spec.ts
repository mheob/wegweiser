/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import type { ListedTask, ListValue, SubtaskValues } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { exampleListedTask } from '#/projects/testing/example-project';
import {
	activeFilters,
	type CompaniesOfTrade,
	type FieldFilter,
	type Filters,
	type Match,
	matchOf,
} from '#/tasks/field-filter';
import { FIELDS, valueOf } from '#/tasks/testing/example-fields';

const OWN: Match = { own: true, subtasks: [] };

const subtask = (
	id: string,
	values: readonly ListValue[],
	completedAt: string | null = null,
): SubtaskValues => ({ completedAt, id, name: id, values: [...values] });

const task = (
	values: readonly ListValue[],
	subtaskValues: readonly SubtaskValues[] = [],
): ListedTask => ({
	...exampleListedTask('task', 'task'),
	subtaskValues: [...subtaskValues],
	values: [...values],
});

const companiesOfTrade: CompaniesOfTrade = (trade) => new Set(trade === 'Dach' ? ['roof'] : []);

const match = (
	listed: ListedTask,
	filters: readonly (readonly [string, FieldFilter])[],
	companies = companiesOfTrade,
): Match | null => matchOf(listed, new Map(filters), 'de-DE', companies);

const range = (from: number | string | null, to: number | string | null): FieldFilter => ({
	from,
	kind: 'range',
	to,
});

const COSTS = valueOf.amount(100);
const OPEN = valueOf.choice('o-open');
const PAID = valueOf.choice('o-paid');

const EXPENSIVE = [FIELDS.amount.id, range(100, null)] as const;
const IS_OPEN = [FIELDS.choice.id, { ids: ['o-open'], kind: 'oneOf' }] as const;
const NO_STATE = [FIELDS.choice.id, { kind: 'empty' }] as const;
const ROOFERS = [FIELDS.provider.id, { kind: 'trade', trade: 'Dach' }] as const;

const notKnown: CompaniesOfTrade = () => null;

describe(matchOf, () => {
	it('matches every task without a filter', () => {
		expect(match(task([]), [])).toStrictEqual(OWN);
	});

	it.each([
		{ field: FIELDS.choice, other: OPEN, value: PAID },
		{
			field: FIELDS.person,
			other: valueOf.person('o-open', 'Max Muster'),
			value: valueOf.person('o-paid', null),
		},
		{
			field: FIELDS.provider,
			other: valueOf.provider('o-open', 'Beispiel Dachbau'),
			value: valueOf.provider('o-paid', 'Grünwerk Gartenbau'),
		},
	])('finds one of several of the type $field.type', ({ field, other, value }) => {
		const filters = [[field.id, { ids: ['o-ordered', 'o-paid'], kind: 'oneOf' }]] as const;

		expect(match(task([value]), filters)).toStrictEqual(OWN);
		expect(match(task([other]), filters)).toBeNull();
		expect(match(task([]), filters)).toBeNull();
	});

	it.each([
		{ name: 'a part in another case', text: 'KELLER', want: OWN },
		{ name: 'ß written as SS', text: 'STRASSE', want: OWN },
		{ name: 'an umlaut of two characters', text: 'für'.normalize('NFD'), want: OWN },
		{ name: 'a phrase with blanks around it', text: '  Keller für  ', want: OWN },
		{ name: 'words that are not one phrase', text: 'Keller Straße', want: null },
	])('looks for $name in a text', ({ text, want }) => {
		const listed = task([valueOf.text('Keller für die Straße')]);
		const filters = [[FIELDS.text.id, { kind: 'contains', text }]] as const;

		expect(match(listed, filters)).toStrictEqual(want);
		expect(match(task([]), filters)).toBeNull();
	});

	it.each([
		{
			above: valueOf.amount(201),
			below: valueOf.amount(99),
			field: FIELDS.amount,
			first: valueOf.amount(100),
			from: 100,
			last: valueOf.amount(200),
			to: 200,
		},
		{
			above: valueOf.number('123456789012.123457'),
			below: valueOf.number('9.499999'),
			field: FIELDS.number,
			first: valueOf.number('9.5'),
			from: '9.5',
			last: valueOf.number('123456789012.123456'),
			to: '123456789012.123456',
		},
		{
			above: valueOf.date('2027-02-01'),
			below: valueOf.date('2026-12-31'),
			field: FIELDS.date,
			first: valueOf.date('2027-01-01'),
			from: '2027-01-01',
			last: valueOf.date('2027-01-31'),
			to: '2027-01-31',
		},
	])(
		'finds from and to, both included, of the type $field.type',
		({ above, below, field, first, from, last, to }) => {
			const all = [below, first, last, above];
			const found = (filter: FieldFilter): ListValue[] =>
				all.filter((value) => match(task([value]), [[field.id, filter]]) !== null);

			expect(found(range(from, to))).toStrictEqual([first, last]);
			expect(found(range(from, null))).toStrictEqual([first, last, above]);
			expect(found(range(null, to))).toStrictEqual([below, first, last]);
			expect(match(task([]), [[field.id, range(null, to)]])).toBeNull();
		},
	);

	it('finds the companies of a trade', () => {
		const roof = task([valueOf.provider('roof', 'Dachbau')]);
		const garden = task([valueOf.provider('garden', 'Gartenbau')]);

		expect(match(roof, [ROOFERS])).toStrictEqual(OWN);
		expect(match(garden, [ROOFERS])).toBeNull();
		expect(match(task([]), [ROOFERS])).toBeNull();
	});

	it('lets a trade match everything while its companies are not known, other filters still count', () => {
		expect(match(task([]), [ROOFERS], notKnown)).toStrictEqual(OWN);
		expect(match(task([]), [ROOFERS, EXPENSIVE], notKnown)).toBeNull();
	});

	it('needs every filter to match', () => {
		const both = task([COSTS, OPEN]);
		const one = task([COSTS, PAID]);

		expect(match(both, [EXPENSIVE, IS_OPEN])).toStrictEqual(OWN);
		expect(match(one, [EXPENSIVE, IS_OPEN])).toBeNull();
	});

	it('names the sub-tasks that match, done or not, only when the task does not', () => {
		const open = subtask('open', [COSTS]);
		const done = subtask('done', [COSTS], '2027-01-04T10:00:00.000Z');
		const subtasks = [open, subtask('cheap', [valueOf.amount(1)]), done];

		expect(match(task([], subtasks), [EXPENSIVE])).toStrictEqual({
			own: false,
			subtasks: [open, done],
		});
		expect(match(task([COSTS], subtasks), [EXPENSIVE])).toStrictEqual(OWN);
	});

	it('does not put together what two filters find on different tasks', () => {
		const costs = subtask('costs', [COSTS]);
		const state = subtask('state', [OPEN]);

		expect(match(task([], [costs, state]), [EXPENSIVE, IS_OPEN])).toBeNull();
		expect(match(task([COSTS], [state]), [EXPENSIVE, IS_OPEN])).toBeNull();
	});

	it('looks at the task only for "empty"', () => {
		const state = subtask('state', [OPEN]);
		const costs = subtask('costs', [COSTS]);

		expect(match(task([], [state]), [NO_STATE])).toStrictEqual(OWN);
		expect(match(task([OPEN], [costs]), [NO_STATE])).toBeNull();
		expect(match(task([], [costs]), [NO_STATE, EXPENSIVE])).toBeNull();
		expect(match(task([COSTS]), [NO_STATE, EXPENSIVE])).toStrictEqual(OWN);
	});
});

describe(activeFilters, () => {
	const ALL = Object.values(FIELDS);
	const active = (filters: Filters, canFilterTrades = true): [string, FieldFilter][] => [
		...activeFilters(filters, ALL, canFilterTrades),
	];

	const EMPTY: FieldFilter = { kind: 'empty' };
	const ONE_OF: FieldFilter = { ids: ['o-open'], kind: 'oneOf' };
	const TRADE: FieldFilter = { kind: 'trade', trade: 'Dach' };
	const CONTAINS: FieldFilter = { kind: 'contains', text: 'Keller' };
	const RANGE = range(null, '5');

	it.each([
		{ field: FIELDS.text, fits: [EMPTY, CONTAINS] },
		{ field: FIELDS.number, fits: [EMPTY, RANGE] },
		{ field: FIELDS.amount, fits: [EMPTY, RANGE] },
		{ field: FIELDS.date, fits: [EMPTY, RANGE] },
		{ field: FIELDS.choice, fits: [EMPTY, ONE_OF] },
		{ field: FIELDS.person, fits: [EMPTY, ONE_OF] },
		{ field: FIELDS.provider, fits: [EMPTY, ONE_OF, TRADE] },
	])('keeps only the kinds that fit the type $field.type', ({ field, fits }) => {
		const kept = [EMPTY, ONE_OF, TRADE, CONTAINS, RANGE].filter(
			(filter) => active(new Map([[field.id, filter]])).length > 0,
		);

		expect(kept).toStrictEqual(fits);
	});

	it('drops the filter of a deleted field and keeps the others', () => {
		const filters = new Map<string, FieldFilter>([
			['f-deleted', EMPTY],
			[FIELDS.text.id, CONTAINS],
		]);

		expect(active(filters)).toStrictEqual([[FIELDS.text.id, CONTAINS]]);
	});

	it('drops a trade without the right', () => {
		expect(active(new Map([[FIELDS.provider.id, TRADE]]), false)).toStrictEqual([]);
	});

	it('drops deleted options, and the filter when none is left', () => {
		const some = new Map([
			[FIELDS.choice.id, { ids: ['o-deleted', 'o-paid'], kind: 'oneOf' } as const],
		]);
		const none = new Map([[FIELDS.choice.id, { ids: ['o-deleted'], kind: 'oneOf' } as const]]);

		expect(active(some)).toStrictEqual([[FIELDS.choice.id, { ids: ['o-paid'], kind: 'oneOf' }]]);
		expect(active(none)).toStrictEqual([]);
	});

	it.each([
		{
			field: FIELDS.text,
			filter: { kind: 'contains', text: ' \t ' },
			name: 'a text of only blanks',
		},
		{ field: FIELDS.amount, filter: range(null, null), name: 'a range without limits' },
	] as const)('drops $name', ({ field, filter }) => {
		expect(active(new Map([[field.id, filter]]))).toStrictEqual([]);
	});

	it('keeps people and companies, and drops a filter without any', () => {
		const people = { ids: ['person'], kind: 'oneOf' } as const;

		expect(active(new Map([[FIELDS.person.id, people]]))).toStrictEqual([
			[FIELDS.person.id, people],
		]);
		expect(active(new Map([[FIELDS.person.id, { ids: [], kind: 'oneOf' }]]))).toStrictEqual([]);
	});
});
