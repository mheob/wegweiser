import type { AppPermission } from '#/access';

// A step without a screenshot: it describes something no screen shows (a mail, an authenticator app).
// Types are hoisted, so this may precede the exports.
const PLAIN: GuideStep = {};

export const TOPICS = ['signIn', 'settings', 'projects', 'maintenance', 'admin'] as const;
export type TopicId = (typeof TOPICS)[number];

export const GLOSSARY_IDS = [
	'authenticator',
	'board',
	'calendarWeek',
	'customField',
	'deletedPerson',
	'history',
	'inspection',
	'interval',
	'involved',
	'maintenance',
	'ownCheck',
	'passkey',
	'project',
	'propertyManagement',
	'responsible',
	'section',
	'serviceProvider',
	'trade',
	'weg',
] as const;
export type GlossaryId = (typeof GLOSSARY_IDS)[number];

export const GUIDE_IDS = [
	'admin-delete-data',
	'admin-history',
	'admin-invite',
	'admin-reset-access',
	'maintenance-entries',
	'maintenance-log',
	'maintenance-weeks',
	'projects-comments',
	'projects-fields',
	'projects-files',
	'projects-filter',
	'projects-my-tasks',
	'projects-providers',
	'projects-rights',
	'projects-tasks',
	'settings-appearance',
	'settings-language',
	'settings-notifications',
	'settings-security',
	'sign-in-authenticator',
	'sign-in-locked-out',
	'sign-in-passkey',
	'sign-in-sso',
] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

/**
 * One step of a guide. `screenshot` is the file name of its image, `<guide id>-<step number>.png`;
 * the generator (`e2e/screenshots/`) writes it to `public/help/<language>/`.
 */
export interface GuideStep {
	readonly screenshot?: string;
}

/**
 * The structure of a guide. Its texts are message keys derived from the id (`guideKeys`): a title,
 * a lead and, per step, a text (and an alt text when the step has a screenshot).
 */
export interface Guide {
	readonly id: GuideId;
	readonly topic: TopicId;
	/** Opens without a session. Only sign-in guides may be public. */
	readonly public: boolean;
	/** The app permission a person needs to see the guide. */
	readonly permission?: AppPermission;
	readonly steps: readonly GuideStep[];
	readonly related: readonly GuideId[];
	readonly glossary: readonly GlossaryId[];
}

export interface GlossaryEntry {
	readonly id: GlossaryId;
	/** Public entries may be linked from public guides. */
	readonly public: boolean;
}

export const GUIDES: readonly Guide[] = [
	{
		glossary: ['passkey'],
		id: 'sign-in-passkey',
		public: true,
		related: ['sign-in-authenticator', 'sign-in-locked-out'],
		steps: [PLAIN, { screenshot: 'sign-in-passkey-2.png' }, PLAIN],
		topic: 'signIn',
	},
	{
		glossary: ['authenticator'],
		id: 'sign-in-authenticator',
		public: true,
		related: ['sign-in-passkey', 'sign-in-locked-out'],
		steps: [PLAIN, PLAIN, PLAIN, PLAIN],
		topic: 'signIn',
	},
	{
		glossary: [],
		id: 'sign-in-sso',
		public: true,
		related: ['sign-in-locked-out'],
		steps: [PLAIN, PLAIN, PLAIN],
		topic: 'signIn',
	},
	{
		glossary: ['passkey'],
		id: 'sign-in-locked-out',
		public: true,
		related: ['sign-in-passkey', 'sign-in-authenticator'],
		steps: [PLAIN, PLAIN, PLAIN, PLAIN],
		topic: 'signIn',
	},
	{
		glossary: [],
		id: 'settings-appearance',
		public: false,
		related: ['settings-language'],
		steps: [PLAIN, { screenshot: 'settings-appearance-2.png' }],
		topic: 'settings',
	},
	{
		glossary: [],
		id: 'settings-language',
		public: false,
		related: ['settings-appearance'],
		steps: [PLAIN, { screenshot: 'settings-language-2.png' }],
		topic: 'settings',
	},
	{
		glossary: [],
		id: 'settings-notifications',
		public: false,
		related: ['settings-language', 'projects-my-tasks'],
		steps: [PLAIN, PLAIN, PLAIN, PLAIN],
		topic: 'settings',
	},
	{
		glossary: ['passkey', 'authenticator'],
		id: 'settings-security',
		public: false,
		related: ['sign-in-passkey', 'sign-in-authenticator'],
		steps: [PLAIN, { screenshot: 'settings-security-2.png' }, PLAIN, PLAIN],
		topic: 'settings',
	},
	{
		glossary: ['project', 'section', 'responsible', 'involved', 'customField'],
		id: 'projects-tasks',
		public: false,
		related: [
			'projects-comments',
			'projects-files',
			'projects-fields',
			'projects-filter',
			'projects-my-tasks',
			'projects-rights',
		],
		steps: [PLAIN, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN],
		topic: 'projects',
	},
	{
		glossary: ['project', 'responsible', 'involved'],
		id: 'projects-comments',
		public: false,
		related: ['projects-tasks', 'settings-notifications'],
		steps: [PLAIN, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN],
		topic: 'projects',
	},
	{
		glossary: ['project'],
		id: 'projects-files',
		public: false,
		related: ['projects-tasks', 'projects-rights'],
		steps: [PLAIN, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN],
		topic: 'projects',
	},
	{
		glossary: ['customField', 'project', 'serviceProvider', 'board', 'propertyManagement'],
		id: 'projects-fields',
		public: false,
		related: ['projects-tasks', 'projects-filter', 'projects-rights', 'projects-providers'],
		steps: [
			{ screenshot: 'projects-fields-1.png' },
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
		],
		topic: 'projects',
	},
	{
		glossary: ['customField', 'project', 'serviceProvider', 'trade', 'board', 'propertyManagement'],
		id: 'projects-filter',
		public: false,
		related: ['projects-tasks', 'projects-fields'],
		steps: [
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			{ screenshot: 'projects-filter-5.png' },
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
		],
		topic: 'projects',
	},
	{
		glossary: ['project', 'responsible', 'involved'],
		id: 'projects-my-tasks',
		public: false,
		related: ['projects-tasks', 'settings-notifications'],
		steps: [{ screenshot: 'projects-my-tasks-1.png' }, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN],
		topic: 'projects',
	},
	{
		glossary: ['project', 'section', 'customField', 'board', 'propertyManagement'],
		id: 'projects-rights',
		public: false,
		related: ['projects-tasks', 'projects-fields'],
		steps: [{ screenshot: 'projects-rights-1.png' }, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN],
		topic: 'projects',
	},
	{
		glossary: ['serviceProvider', 'trade', 'customField', 'board', 'propertyManagement'],
		id: 'projects-providers',
		permission: 'providers.manage',
		public: false,
		related: ['projects-tasks', 'projects-fields'],
		steps: [
			{ screenshot: 'projects-providers-1.png' },
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
		],
		topic: 'projects',
	},
	{
		glossary: [
			'maintenance',
			'inspection',
			'ownCheck',
			'interval',
			'serviceProvider',
			'board',
			'propertyManagement',
		],
		id: 'maintenance-entries',
		permission: 'maintenance.manage',
		public: false,
		related: [
			'maintenance-log',
			'maintenance-weeks',
			'projects-providers',
			'settings-notifications',
		],
		steps: [
			{ screenshot: 'maintenance-entries-1.png' },
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
		],
		topic: 'maintenance',
	},
	{
		glossary: ['maintenance', 'inspection', 'interval', 'board', 'propertyManagement'],
		id: 'maintenance-log',
		permission: 'maintenance.manage',
		public: false,
		related: ['maintenance-entries', 'maintenance-weeks'],
		steps: [
			{ screenshot: 'maintenance-log-1.png' },
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
		],
		topic: 'maintenance',
	},
	{
		glossary: ['calendarWeek', 'ownCheck', 'interval', 'board'],
		id: 'maintenance-weeks',
		permission: 'maintenance.manage',
		public: false,
		related: ['maintenance-entries', 'maintenance-log'],
		steps: [
			PLAIN,
			PLAIN,
			{ screenshot: 'maintenance-weeks-3.png' },
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
			PLAIN,
		],
		topic: 'maintenance',
	},
	{
		glossary: ['board'],
		id: 'admin-invite',
		permission: 'users.manage',
		public: false,
		related: ['admin-reset-access'],
		steps: [{ screenshot: 'admin-invite-1.png' }, PLAIN, PLAIN, PLAIN],
		topic: 'admin',
	},
	{
		glossary: [],
		id: 'admin-reset-access',
		permission: 'users.manage',
		public: false,
		related: ['admin-invite'],
		steps: [PLAIN, PLAIN, PLAIN],
		topic: 'admin',
	},
	{
		glossary: ['history', 'deletedPerson'],
		id: 'admin-history',
		permission: 'users.manage',
		public: false,
		related: ['admin-delete-data'],
		steps: [PLAIN, { screenshot: 'admin-history-2.png' }, PLAIN],
		topic: 'admin',
	},
	{
		glossary: ['deletedPerson', 'history'],
		id: 'admin-delete-data',
		permission: 'users.manage',
		public: false,
		related: ['admin-history'],
		steps: [PLAIN, PLAIN, PLAIN, PLAIN],
		topic: 'admin',
	},
];

export const GLOSSARY: readonly GlossaryEntry[] = [
	{ id: 'authenticator', public: true },
	{ id: 'board', public: false },
	{ id: 'calendarWeek', public: false },
	{ id: 'customField', public: false },
	{ id: 'deletedPerson', public: false },
	{ id: 'history', public: false },
	{ id: 'inspection', public: false },
	{ id: 'interval', public: false },
	{ id: 'involved', public: false },
	{ id: 'maintenance', public: false },
	{ id: 'ownCheck', public: false },
	{ id: 'passkey', public: true },
	{ id: 'project', public: false },
	{ id: 'propertyManagement', public: false },
	{ id: 'responsible', public: false },
	{ id: 'section', public: false },
	{ id: 'serviceProvider', public: false },
	{ id: 'trade', public: false },
	{ id: 'weg', public: false },
];

/**
 * @param id - A guide id.
 * @returns The guide, or `undefined` for an address that names no guide.
 */
export function findGuide(id: string): Guide | undefined {
	return GUIDES.find((guide) => guide.id === id);
}
