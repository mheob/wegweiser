import type { ListedProvider, Provider, ProviderTask } from '@wegweiser/shared';

import { EXAMPLE_PROJECT, TASKS } from '#/projects/testing/example-project';
import { CHILD_ID } from '#/tasks/testing/example-task';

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

const TASK: ProviderTask = {
	completedAt: null,
	due: null,
	id: '',
	name: '',
	parentName: null,
	projectArchived: false,
	projectId: EXAMPLE_PROJECT.id,
	projectName: EXAMPLE_PROJECT.name,
};

/** Invented tasks as the API orders them: three open ones, one of them overdue, then two done ones. */
export const EXAMPLE_PROVIDER_TASKS: ProviderTask[] = [
	{ ...TASK, due: '2000-01-15', id: TASKS.gutter, name: 'Dachrinne reinigen' },
	{
		...TASK,
		due: '2999-02-01',
		id: CHILD_ID,
		name: 'Laub entfernen',
		parentName: 'Dachrinne reinigen',
	},
	{
		...TASK,
		id: TASKS.contractor,
		name: 'Heizung entlüften',
		projectArchived: true,
		projectId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
		projectName: 'Winterdienst',
	},
	{
		...TASK,
		completedAt: '2027-01-04T10:00:00.000Z',
		due: '2000-02-01',
		id: TASKS.lawn,
		name: 'Rasen mähen',
	},
	{
		...TASK,
		completedAt: '2026-12-04T10:00:00.000Z',
		id: TASKS.hedge,
		name: 'Hecke schneiden',
	},
];
