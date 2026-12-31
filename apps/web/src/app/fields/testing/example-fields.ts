import type { ProjectField } from '@wegweiser/shared';

const FIELDS = {
	company: 'ffffffff-0000-4000-8000-000000000007',
	contact: 'ffffffff-0000-4000-8000-000000000006',
	cost: 'ffffffff-0000-4000-8000-000000000003',
	inspection: 'ffffffff-0000-4000-8000-000000000004',
	meter: 'ffffffff-0000-4000-8000-000000000002',
	place: 'ffffffff-0000-4000-8000-000000000005',
	reference: 'ffffffff-0000-4000-8000-000000000001',
} as const;

const OPTIONS = {
	attic: 'eeeeeeee-0000-4000-8000-000000000003',
	cellar: 'eeeeeeee-0000-4000-8000-000000000001',
	stairs: 'eeeeeeee-0000-4000-8000-000000000002',
} as const;

/** Invented fields, one of each type, as a person who may see amounts gets them. */
const EXAMPLE_FIELDS: readonly ProjectField[] = [
	{ id: FIELDS.reference, name: 'Aktenzeichen', options: [], type: 'text', used: 0 },
	{ id: FIELDS.meter, name: 'Zählerstand in kWh', options: [], type: 'number', used: 1 },
	{ id: FIELDS.cost, name: 'Kosten', options: [], type: 'amount', used: 4 },
	{ id: FIELDS.inspection, name: 'Letzte Prüfung', options: [], type: 'date', used: 2 },
	{
		id: FIELDS.place,
		name: 'Ort',
		options: [
			{ id: OPTIONS.cellar, name: 'Keller', used: 2 },
			{ id: OPTIONS.stairs, name: 'Treppenhaus', used: 1 },
			{ id: OPTIONS.attic, name: 'Dachboden', used: 0 },
		],
		type: 'choice',
		used: 3,
	},
	{ id: FIELDS.contact, name: 'Vor Ort dabei', options: [], type: 'person', used: 0 },
	{ id: FIELDS.company, name: 'Firma', options: [], type: 'provider', used: 1 },
];

/** The same fields for a person who may not see amounts. */
const FIELDS_WITHOUT_AMOUNTS: readonly ProjectField[] = EXAMPLE_FIELDS.map((field) =>
	field.type === 'amount' ? { ...field, used: null } : field,
);

export { EXAMPLE_FIELDS, FIELDS, FIELDS_WITHOUT_AMOUNTS, OPTIONS };
