import { INTRODUCTION_VERSION, type MeResponse } from '@wegweiser/shared';

/** Invented people for specs and stories. */
export const BOARD_ME: MeResponse = {
	email: 'erika@example.org',
	id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11',
	// The introduction is done, so the shell stories stay quiet; a story that wants it sets 0.
	introductionVersion: INTRODUCTION_VERSION,
	locale: 'de',
	methods: { passkeys: 1, password: false, sso: [], totp: false },
	name: 'Erika Beispiel',
	permissions: ['amounts.read', 'providers.manage', 'maintenance.manage'],
	roles: ['board'],
	setupComplete: true,
};

export const ADMIN_ME: MeResponse = {
	...BOARD_ME,
	email: 'max@example.org',
	id: '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22',
	name: 'Max Muster',
	permissions: ['users.manage', 'projects.create'],
	roles: ['admin'],
};
