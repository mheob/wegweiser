import { describe, expect, it } from 'vite-plus/test';

import { fieldOf } from '#/tasks/field-display';
import { FIELDS, valueOf } from '#/tasks/testing/example-fields';

describe(fieldOf, () => {
	it('gives the field the value of the task', () => {
		const values = [valueOf.text('Keller'), valueOf.amount(1250)];

		expect(fieldOf(FIELDS.amount, values)).toStrictEqual({
			id: FIELDS.amount.id,
			name: 'Kosten',
			type: 'amount',
			value: 1250,
		});
	});

	it('keeps the options of a choice, with a value and without', () => {
		const { id, name, options } = FIELDS.choice;

		expect(fieldOf(FIELDS.choice, [valueOf.choice('o-paid')])).toStrictEqual({
			id,
			name,
			options,
			type: 'choice',
			value: 'o-paid',
		});
		expect(fieldOf(FIELDS.choice, [])).toStrictEqual({
			id,
			name,
			options,
			type: 'choice',
			value: null,
		});
	});

	it('is null without a value', () => {
		expect(fieldOf(FIELDS.person, [valueOf.text('Keller')])).toStrictEqual({
			id: FIELDS.person.id,
			name: 'Ansprechperson',
			type: 'person',
			value: null,
		});
	});
});
