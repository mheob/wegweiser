import type { ListedProvider, Provider } from '@wegweiser/shared';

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
			phone: '+49 800 5550104',
			role: 'Kundendienst',
		},
	],
	email: 'info@example.org',
	id: '11111111-0000-4000-8000-000000000003',
	note: 'Wartung im Herbst',
	phone: '+49 800 5550103',
	trades: ['Heizung', 'Ölfeuerung'],
};

/** Invented companies and people, sorted by company as the API answers them. */
export const EXAMPLE_PROVIDERS: ListedProvider[] = [
	{
		...PLAIN,
		company: 'Beispiel Dachbau',
		id: '11111111-0000-4000-8000-000000000001',
		openTasks: 0,
		trades: ['Dach'],
	},
	{
		...PLAIN,
		company: 'Grünwerk Gartenbau',
		id: '11111111-0000-4000-8000-000000000002',
		openTasks: 1,
		phone: '+49 800 5550102',
		trades: ['Gartenpflege', 'Winterdienst'],
	},
	{ ...EXAMPLE_PROVIDER, openTasks: 3 },
	{
		...PLAIN,
		archivedAt: '2026-11-02T09:00:00.000Z',
		company: 'Straßenglanz Reinigung',
		id: '11111111-0000-4000-8000-000000000004',
		openTasks: 0,
		phone: 'nur per E-Mail',
		trades: ['Reinigung', 'Winterdienst'],
	},
];
