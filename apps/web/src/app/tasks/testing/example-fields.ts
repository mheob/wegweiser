import type { FieldType, ListField, ListValue } from '@wegweiser/shared';

/** An invented field of a project for each type; the options are not in the order of their names. */
const FIELDS = {
	amount: { id: 'f-amount', name: 'Kosten', options: [], type: 'amount' },
	choice: {
		id: 'f-choice',
		name: 'Stand',
		options: [
			{ id: 'o-open', name: 'Offen' },
			{ id: 'o-ordered', name: 'Beauftragt' },
			{ id: 'o-paid', name: 'Bezahlt' },
		],
		type: 'choice',
	},
	date: { id: 'f-date', name: 'Termin', options: [], type: 'date' },
	number: { id: 'f-number', name: 'Zählerstand', options: [], type: 'number' },
	person: { id: 'f-person', name: 'Ansprechperson', options: [], type: 'person' },
	provider: { id: 'f-provider', name: 'Firma', options: [], type: 'provider' },
	text: { id: 'f-text', name: 'Ort', options: [], type: 'text' },
} satisfies Record<FieldType, ListField>;

/** Makes a value of each type in the fields above. */
const valueOf = {
	amount: (value: number): ListValue => ({ field: FIELDS.amount.id, type: 'amount', value }),
	choice: (value: string): ListValue => ({ field: FIELDS.choice.id, type: 'choice', value }),
	date: (value: string): ListValue => ({ field: FIELDS.date.id, type: 'date', value }),
	number: (value: string): ListValue => ({ field: FIELDS.number.id, type: 'number', value }),
	person: (id: string, name: string | null): ListValue => ({
		field: FIELDS.person.id,
		type: 'person',
		value: { active: name !== null, id, name },
	}),
	provider: (id: string, company: string): ListValue => ({
		field: FIELDS.provider.id,
		type: 'provider',
		value: { archived: false, company, id },
	}),
	text: (value: string): ListValue => ({ field: FIELDS.text.id, type: 'text', value }),
};

export { FIELDS, valueOf };
