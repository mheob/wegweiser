import type { Provider } from '@wegweiser/shared';

const PLAIN: Provider = {
	address: null,
	archivedAt: null,
	company: '',
	contacts: [],
	email: null,
	id: '',
	note: null,
	phone: null,
	revision: 1,
	trades: [],
};

/** An invented company with every detail. */
export const EXAMPLE_PROVIDER: Provider = {
	...PLAIN,
	address: 'Musterweg 3\n12345 Musterstadt',
	company: 'Müller Wärme GmbH',
	contacts: [
		{
			email: 'oezlem@example.org',
			name: 'Özlem Beispiel',
			phone: '0800 555 01 04',
			role: 'Kundendienst',
		},
	],
	email: 'info@example.org',
	id: '11111111-0000-4000-8000-000000000003',
	note: 'Wartung im Herbst',
	phone: '+49 (0) 800 / 555-01 03',
	trades: ['Heizung', 'Ölfeuerung'],
};

/** Invented companies and people, sorted by company as the API answers them. */
export const EXAMPLE_PROVIDERS: Provider[] = [
	{
		...PLAIN,
		company: 'Beispiel Dachbau',
		id: '11111111-0000-4000-8000-000000000001',
		trades: ['Dach'],
	},
	{
		...PLAIN,
		company: 'Grünwerk Gartenbau',
		id: '11111111-0000-4000-8000-000000000002',
		phone: '0800 555 01 02',
		trades: ['Gartenpflege', 'Winterdienst'],
	},
	EXAMPLE_PROVIDER,
	{
		...PLAIN,
		archivedAt: '2026-11-02T09:00:00.000Z',
		company: 'Straßenglanz Reinigung',
		id: '11111111-0000-4000-8000-000000000004',
		phone: 'nur per E-Mail',
		trades: ['Reinigung', 'Winterdienst'],
	},
];
