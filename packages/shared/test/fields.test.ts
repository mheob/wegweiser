import { describe, expect, it } from 'vite-plus/test';

import {
	amountChangeSchema,
	API_ERROR_CODES,
	API_PATHS,
	createFieldSchema,
	createOptionSchema,
	decimalSchema,
	deleteUsedSchema,
	FIELD_TYPES,
	listFieldSchema,
	listValueSchema,
	MAX_CENTS,
	MAX_DECIMALS,
	MAX_FIELD_NAME,
	MAX_FIELD_TEXT,
	MAX_FIELDS,
	MAX_OPTIONS,
	projectFieldsResponseSchema,
	providerNamesResponseSchema,
	setFieldValueSchema,
	taskFieldParamSchema,
	taskFieldSchema,
	updateFieldSchema,
} from '#/index';

const ID = '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11';
const OTHER_ID = '7d3c2b1a-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

/** A value a person sends, per type. */
const SENT = {
	amount: -123_456,
	choice: ID,
	date: '2027-01-08',
	number: '-12.5',
	person: ID,
	provider: ID,
	text: 'Rauchmelder',
} as const;

const accepts = (type: string, value: unknown): boolean =>
	setFieldValueSchema.safeParse({ type, value }).success;

describe('the limits of fields', () => {
	it('are the ones of the plan', () => {
		expect({
			MAX_CENTS,
			MAX_DECIMALS,
			MAX_FIELD_NAME,
			MAX_FIELD_TEXT,
			MAX_FIELDS,
			MAX_OPTIONS,
		}).toStrictEqual({
			MAX_CENTS: 99_999_999_999,
			MAX_DECIMALS: 6,
			MAX_FIELD_NAME: 100,
			MAX_FIELD_TEXT: 500,
			MAX_FIELDS: 50,
			MAX_OPTIONS: 100,
		});
	});
});

describe('decimal schema', () => {
	it.each(['0', '7', '-12.5', '0.1', '-0.000001', '999999999999.999999', '-999999999999'])(
		'takes %s',
		(value) => {
			expect(decimalSchema.parse(value)).toBe(value);
		},
	);

	it.each([
		'',
		'007',
		'1.',
		'.5',
		'1e3',
		'-0',
		'-0.0',
		'+1',
		'1,5',
		' 1',
		'1\n',
		'--1',
		'NaN',
		'1000000000000',
		'0.1234567',
	])('refuses %j', (value) => {
		expect(decimalSchema.safeParse(value).success).toBe(false);
	});

	it.each(['1.50', '1.0', '0.000000'])(
		'refuses %s: a number has one form, so equal numbers are equal texts',
		(value) => {
			expect(decimalSchema.safeParse(value).success).toBe(false);
		},
	);

	it('refuses a number that is not a text', () => {
		expect(decimalSchema.safeParse(1.5).success).toBe(false);
	});
});

describe('naming fields and options', () => {
	it.each(FIELD_TYPES)('creates a field of the type %s', (type) => {
		expect(createFieldSchema.parse({ name: ' Kosten ', type })).toStrictEqual({
			name: 'Kosten',
			type,
		});
	});

	it('refuses an unknown type and an unknown key', () => {
		expect(createFieldSchema.safeParse({ name: 'Kosten', type: 'formula' }).success).toBe(false);
		expect(createFieldSchema.safeParse({ name: 'Kosten' }).success).toBe(false);
		expect(createOptionSchema.safeParse({ name: 'Hoch', type: 'text' }).success).toBe(false);
	});

	it.each(['', '  ', 'a\nb', 'a\u0000b', 'a'.repeat(MAX_FIELD_NAME + 1)])(
		'refuses the name %j everywhere',
		(name) => {
			expect(createFieldSchema.safeParse({ name, type: 'text' }).success).toBe(false);
			expect(createOptionSchema.safeParse({ name }).success).toBe(false);
			expect(updateFieldSchema.safeParse({ name }).success).toBe(false);
		},
	);

	it('takes a name of the full length', () => {
		const name = 'a'.repeat(MAX_FIELD_NAME);

		expect(createFieldSchema.safeParse({ name, type: 'text' }).success).toBe(true);
		expect(createOptionSchema.parse({ name })).toStrictEqual({ name });
	});

	it('changes the name, the place or both, but not the type', () => {
		expect(updateFieldSchema.parse({ index: 0 })).toStrictEqual({ index: 0 });
		expect(updateFieldSchema.parse({ index: 2, name: ' Neu ' })).toStrictEqual({
			index: 2,
			name: 'Neu',
		});
		expect(updateFieldSchema.safeParse({}).success).toBe(false);
		expect(updateFieldSchema.safeParse({ index: -1 }).success).toBe(false);
		expect(updateFieldSchema.safeParse({ name: 'Neu', type: 'text' }).success).toBe(false);
	});

	it.each([0, 3, null])('confirms a deletion with the number %j', (used) => {
		expect(deleteUsedSchema.parse({ used })).toStrictEqual({ used });
	});

	it.each([{}, { used: -1 }, { used: 1.5 }, { used: '3' }])('refuses the deletion %j', (body) => {
		expect(deleteUsedSchema.safeParse(body).success).toBe(false);
	});
});

describe('set field value schema', () => {
	it.each(FIELD_TYPES)('takes a value and null for %s', (type) => {
		for (const value of [SENT[type], null]) {
			expect(setFieldValueSchema.parse({ type, value })).toStrictEqual({ type, value });
		}
	});

	it.each([
		['text', 5],
		['number', 12.5],
		['number', '12,5'],
		['number', 'viel'],
		['amount', '12.5'],
		['amount', 12.5],
		['date', 'Dach'],
		['date', 20_270_108],
		['choice', 'Dach'],
		['person', '2027-01-08'],
		['provider', 'Beispiel GmbH'],
	])('refuses the value of another type for %s: %j', (type, value) => {
		expect(accepts(type, value)).toBe(false);
	});

	it('refuses an unknown type, a missing value and an unknown key', () => {
		expect(accepts('formula', '1')).toBe(false);
		expect(setFieldValueSchema.safeParse({ type: 'text' }).success).toBe(false);
		expect(setFieldValueSchema.safeParse({ note: '', type: 'text', value: 'a' }).success).toBe(
			false,
		);
	});

	it('trims a text and turns an empty one into null', () => {
		expect(setFieldValueSchema.parse({ type: 'text', value: ' Dach ' }).value).toBe('Dach');
		expect(setFieldValueSchema.parse({ type: 'text', value: '  ' }).value).toBeNull();
	});

	it('refuses a line break and a null character in a text', () => {
		expect(accepts('text', 'a\nb')).toBe(false);
		expect(accepts('text', 'a\u2028b')).toBe(false);
		expect(accepts('text', 'a\u0000b')).toBe(false);
	});

	it('takes a text up to its limit', () => {
		expect(accepts('text', 'a'.repeat(MAX_FIELD_TEXT))).toBe(true);
		expect(accepts('text', 'a'.repeat(MAX_FIELD_TEXT + 1))).toBe(false);
	});

	it('takes an amount up to its limit, of both signs', () => {
		expect(accepts('amount', MAX_CENTS)).toBe(true);
		expect(accepts('amount', -MAX_CENTS)).toBe(true);
		expect(accepts('amount', MAX_CENTS + 1)).toBe(false);
		expect(accepts('amount', -MAX_CENTS - 1)).toBe(false);
	});

	it.each(['2027-02-29', '2027-1-8', '2027-01-08T10:00:00Z', '0000-01-01'])(
		'refuses the date %s',
		(date) => {
			expect(accepts('date', date)).toBe(false);
		},
	);

	it.each(['choice', 'person', 'provider'])('lowercases the id of a %s', (type) => {
		expect(setFieldValueSchema.parse({ type, value: ID.toUpperCase() }).value).toBe(ID);
	});
});

describe('the answers about fields', () => {
	it('lists the fields of a project with their options', () => {
		const body = {
			fields: [
				{ id: ID, name: 'Kosten', options: [], type: 'amount', used: null },
				{
					id: OTHER_ID,
					name: 'Gewerk',
					options: [{ id: ID, name: 'Dach', used: 2 }],
					type: 'choice',
					used: 2,
				},
			],
		};

		expect(projectFieldsResponseSchema.parse(body)).toStrictEqual(body);
	});

	const field = { id: ID, name: 'Feld' };
	const shown = {
		amount: { ...field, type: 'amount', value: -500 },
		choice: {
			...field,
			options: [{ id: OTHER_ID, name: 'Dach' }],
			type: 'choice',
			value: OTHER_ID,
		},
		date: { ...field, type: 'date', value: '2027-01-08' },
		number: { ...field, type: 'number', value: '12.5' },
		person: {
			...field,
			type: 'person',
			value: { active: false, id: OTHER_ID, name: null },
		},
		provider: {
			...field,
			type: 'provider',
			value: { archived: true, company: 'Beispiel GmbH', id: OTHER_ID },
		},
		text: { ...field, type: 'text', value: 'a'.repeat(MAX_FIELD_TEXT + 1) },
	} as const;

	it.each(FIELD_TYPES)('shows a %s on a task, filled and empty', (type) => {
		expect(taskFieldSchema.parse(shown[type])).toStrictEqual(shown[type]);
		expect(taskFieldSchema.parse({ ...shown[type], value: null }).value).toBeNull();
	});

	it.each(FIELD_TYPES)('lists a value of the type %s, never an empty one', (type) => {
		const listed = { field: ID, type, value: shown[type].value };

		expect(listValueSchema.parse(listed)).toStrictEqual(listed);
		expect(listValueSchema.safeParse({ ...listed, value: null }).success).toBe(false);
	});

	it('lists a field with its options and without what only its settings show', () => {
		const listed = {
			id: ID,
			name: 'Gewerk',
			options: [{ id: OTHER_ID, name: 'Dach' }],
			type: 'choice',
		};

		expect(listFieldSchema.parse({ ...listed, used: 2 })).toStrictEqual(listed);
	});

	it('drops the contact details of a provider', () => {
		const value = { ...shown.provider.value, phone: '+49 800 5550100' };

		expect(taskFieldSchema.parse({ ...shown.provider, value })).toStrictEqual(shown.provider);
		expect(listValueSchema.parse({ field: ID, type: 'provider', value }).value).toStrictEqual(
			shown.provider.value,
		);
	});

	it('shows a change of an amount, also when the field is gone', () => {
		const change = {
			actor: { active: true, id: ID, name: 'Erika Beispiel' },
			after: null,
			at: '2027-01-08T09:00:00.000Z',
			before: 12_345,
			field: null,
			id: '42',
		};

		expect(amountChangeSchema.parse(change)).toStrictEqual(change);
		expect(amountChangeSchema.safeParse({ ...change, before: 1.5 }).success).toBe(false);
	});

	it('names the companies to choose from and nothing else of them', () => {
		const provider = { company: 'Beispiel GmbH', id: ID };

		expect(
			providerNamesResponseSchema.parse({ providers: [{ ...provider, email: 'a@example.org' }] }),
		).toStrictEqual({ providers: [provider] });
	});
});

describe('the api of fields', () => {
	it('reads the ids of a task and a field in either case', () => {
		expect(
			taskFieldParamSchema.parse({ fieldId: OTHER_ID.toUpperCase(), id: ID.toUpperCase() }),
		).toStrictEqual({ fieldId: OTHER_ID, id: ID });
		expect(taskFieldParamSchema.safeParse({ fieldId: 'abc', id: ID }).success).toBe(false);
		expect(taskFieldParamSchema.safeParse({ fieldId: ID, id: 'abc' }).success).toBe(false);
	});

	it('has its paths and error codes', () => {
		expect(API_PATHS).toMatchObject({
			fieldOptions: '/api/field-options',
			fields: '/api/fields',
		});
		expect(API_ERROR_CODES).toStrictEqual(
			expect.arrayContaining(['name_taken', 'limit_reached', 'usage_changed', 'provider_in_use']),
		);
	});
});
