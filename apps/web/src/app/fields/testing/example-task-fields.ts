/* oxlint-disable typescript/prefer-readonly-parameter-types -- example data of stories and specs */
import { type TaskField, taskFieldSchema } from '@wegweiser/shared';

import { FIELDS, OPTIONS } from '#/fields/testing/example-fields';
import { EXAMPLE_PROVIDER } from '#/providers/testing/example-providers';
import { ERIKA } from '#/tasks/testing/example-task';

/** Invented fields of a task, one of each type and all filled, for a person who may see amounts. */
const TASK_FIELDS: readonly TaskField[] = [
	{ id: FIELDS.reference, name: 'Aktenzeichen', type: 'text', value: 'AZ 12/2027' },
	{ id: FIELDS.meter, name: 'Zählerstand in kWh', type: 'number', value: '1234.5' },
	{ id: FIELDS.cost, name: 'Kosten', type: 'amount', value: 123_456 },
	{ id: FIELDS.inspection, name: 'Letzte Prüfung', type: 'date', value: '2027-01-08' },
	{
		id: FIELDS.place,
		name: 'Ort',
		options: [
			{ id: OPTIONS.cellar, name: 'Keller' },
			{ id: OPTIONS.stairs, name: 'Treppenhaus' },
			{ id: OPTIONS.attic, name: 'Dachboden' },
		],
		type: 'choice',
		value: OPTIONS.stairs,
	},
	{ id: FIELDS.contact, name: 'Vor Ort dabei', type: 'person', value: ERIKA },
	{
		id: FIELDS.company,
		name: 'Firma',
		type: 'provider',
		value: { archived: false, company: EXAMPLE_PROVIDER.company, id: EXAMPLE_PROVIDER.id },
	},
];

/** The same fields without a value. */
const EMPTY_TASK_FIELDS: readonly TaskField[] = TASK_FIELDS.map((field) => ({
	...field,
	value: null,
}));

/**
 * @param id - A field.
 * @param value - Its value, as the API answers it.
 * @param fields - The fields it is one of.
 * @returns The fields with that value.
 */
function withFieldValue(
	id: string,
	value: unknown,
	fields: readonly TaskField[] = TASK_FIELDS,
): TaskField[] {
	return fields.map((field) =>
		field.id === id ? taskFieldSchema.parse({ ...field, value }) : field,
	);
}

/**
 * @param ids - The fields that are gone.
 * @returns The others.
 */
function withoutFields(...ids: readonly string[]): TaskField[] {
	return TASK_FIELDS.filter(({ id }) => !ids.includes(id));
}

export { EMPTY_TASK_FIELDS, TASK_FIELDS, withFieldValue, withoutFields };
