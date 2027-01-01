/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { germanTranslator, type ListedTask, type ListValue } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { exampleListedTask } from '#/projects/testing/example-project';
import { sortByField } from '#/tasks/field-sort';
import { FIELDS, valueOf } from '#/tasks/testing/example-fields';

const SHOWN = { locale: 'de', t: germanTranslator } as const;

const task = (id: string, ...values: readonly ListValue[]): ListedTask => ({
	...exampleListedTask(id, id),
	values: [...values],
});

const ids = (tasks: readonly ListedTask[]): string[] => tasks.map(({ id }) => id);

describe(sortByField, () => {
	// Each in ascending order.
	it.each([
		{
			name: 'text by the alphabet of the language',
			type: 'text',
			values: [valueOf.text('alt'), valueOf.text('Ärger'), valueOf.text('Boden')],
		},
		{
			name: 'numbers by size',
			type: 'number',
			values: [valueOf.number('-3'), valueOf.number('9.5'), valueOf.number('10')],
		},
		{
			name: 'long numbers by their last digit',
			type: 'number',
			values: [
				valueOf.number('123456789012.123455'),
				valueOf.number('123456789012.123456'),
				valueOf.number('123456789012.123457'),
			],
		},
		{
			name: 'amounts by size',
			type: 'amount',
			values: [valueOf.amount(-500), valueOf.amount(0), valueOf.amount(10_000)],
		},
		{
			name: 'dates by time',
			type: 'date',
			values: [valueOf.date('2026-12-31'), valueOf.date('2027-01-02'), valueOf.date('2027-01-10')],
		},
		{
			name: 'options in their own order',
			type: 'choice',
			values: [valueOf.choice('o-open'), valueOf.choice('o-ordered'), valueOf.choice('o-paid')],
		},
		{
			name: 'people by the name shown',
			type: 'person',
			values: [
				valueOf.person('3', 'Ägidius Beispiel'),
				// Shown as "Gelöschte Person".
				valueOf.person('2', null),
				valueOf.person('1', 'Max Muster'),
			],
		},
		{
			name: 'companies by name',
			type: 'provider',
			values: [
				valueOf.provider('3', 'Ähre Garten'),
				valueOf.provider('2', 'Beispiel Dachbau'),
				valueOf.provider('1', 'Müller Wärme'),
			],
		},
	] as const)('sorts $name, without a value last in both directions', ({ type, values }) => {
		const [first, second, third] = values;
		const tasks = [
			task('none'),
			task('second', second),
			task('third', third),
			task('none too'),
			task('first', first),
		];

		expect(ids(sortByField(tasks, FIELDS[type], false, SHOWN))).toStrictEqual([
			'first',
			'second',
			'third',
			'none',
			'none too',
		]);
		expect(ids(sortByField(tasks, FIELDS[type], true, SHOWN))).toStrictEqual([
			'third',
			'second',
			'first',
			'none',
			'none too',
		]);
	});

	it('keeps the order of the project for equal values, in both directions', () => {
		const tasks = [
			task('b', valueOf.amount(5)),
			task('a', valueOf.amount(5)),
			task('c', valueOf.amount(1)),
		];

		expect(ids(sortByField(tasks, FIELDS.amount, false, SHOWN))).toStrictEqual(['c', 'b', 'a']);
		expect(ids(sortByField(tasks, FIELDS.amount, true, SHOWN))).toStrictEqual(['b', 'a', 'c']);
	});

	it('uses only the own values of a task and leaves the given list as it is', () => {
		const parent: ListedTask = {
			...task('parent'),
			subtaskValues: [{ completedAt: null, id: 'sub', name: 'sub', values: [valueOf.amount(1)] }],
		};
		const tasks = [parent, task('own', valueOf.amount(5))];

		expect(ids(sortByField(tasks, FIELDS.amount, false, SHOWN))).toStrictEqual(['own', 'parent']);
		expect(ids(tasks)).toStrictEqual(['parent', 'own']);
	});
});
