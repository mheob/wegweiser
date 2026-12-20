import type { AppPermission } from '#/access';

export const TOPICS = ['signIn', 'settings', 'admin'] as const;
export type TopicId = (typeof TOPICS)[number];

export const GLOSSARY_IDS = [
	'authenticator',
	'board',
	'passkey',
	'propertyManagement',
	'weg',
] as const;
export type GlossaryId = (typeof GLOSSARY_IDS)[number];

export const GUIDE_IDS = [
	'admin-invite',
	'admin-reset-access',
	'settings-appearance',
	'settings-language',
	'settings-security',
	'sign-in-authenticator',
	'sign-in-locked-out',
	'sign-in-passkey',
	'sign-in-sso',
] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

/** One step of a guide. `screenshot` is the file name of its image once screenshots exist (#123). */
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

const steps = (count: number): readonly GuideStep[] => Array.from({ length: count }, () => ({}));

export const GUIDES: readonly Guide[] = [
	{
		glossary: ['passkey'],
		id: 'sign-in-passkey',
		public: true,
		related: ['sign-in-authenticator', 'sign-in-locked-out'],
		steps: steps(3),
		topic: 'signIn',
	},
	{
		glossary: ['authenticator'],
		id: 'sign-in-authenticator',
		public: true,
		related: ['sign-in-passkey', 'sign-in-locked-out'],
		steps: steps(4),
		topic: 'signIn',
	},
	{
		glossary: [],
		id: 'sign-in-sso',
		public: true,
		related: ['sign-in-locked-out'],
		steps: steps(3),
		topic: 'signIn',
	},
	{
		glossary: ['passkey'],
		id: 'sign-in-locked-out',
		public: true,
		related: ['sign-in-passkey', 'sign-in-authenticator'],
		steps: steps(4),
		topic: 'signIn',
	},
	{
		glossary: [],
		id: 'settings-appearance',
		public: false,
		related: ['settings-language'],
		steps: steps(3),
		topic: 'settings',
	},
	{
		glossary: [],
		id: 'settings-language',
		public: false,
		related: ['settings-appearance'],
		steps: steps(2),
		topic: 'settings',
	},
	{
		glossary: ['passkey', 'authenticator'],
		id: 'settings-security',
		public: false,
		related: ['sign-in-passkey', 'sign-in-authenticator'],
		steps: steps(4),
		topic: 'settings',
	},
	{
		glossary: ['board'],
		id: 'admin-invite',
		permission: 'users.manage',
		public: false,
		related: ['admin-reset-access'],
		steps: steps(4),
		topic: 'admin',
	},
	{
		glossary: [],
		id: 'admin-reset-access',
		permission: 'users.manage',
		public: false,
		related: ['admin-invite'],
		steps: steps(3),
		topic: 'admin',
	},
];

export const GLOSSARY: readonly GlossaryEntry[] = [
	{ id: 'authenticator', public: true },
	{ id: 'board', public: false },
	{ id: 'passkey', public: true },
	{ id: 'propertyManagement', public: false },
	{ id: 'weg', public: false },
];

/**
 * @param id - A guide id.
 * @returns The guide, or `undefined` for an address that names no guide.
 */
export function findGuide(id: string): Guide | undefined {
	return GUIDES.find((guide) => guide.id === id);
}
