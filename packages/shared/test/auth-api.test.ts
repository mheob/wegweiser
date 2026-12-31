import { describe, expect, it } from 'vite-plus/test';

import {
	API_ERROR_CODES,
	acceptInvitationRequestSchema,
	anonymizeRequestSchema,
	apiErrorSchema,
	createPasswordRequestSchema,
	INTRODUCTION_VERSION,
	inviteRequestSchema,
	meResponseSchema,
	personSchema,
	setIntroductionRequestSchema,
	setLocaleRequestSchema,
	setRolesRequestSchema,
} from '#/index';

/** The signed-in person as the API answers it. */
const me = {
	email: 'erika@example.org',
	id: '3f1c1a0e-6a46-4d9a-9a52-0c2f0b1d7a11',
	introductionVersion: 0,
	locale: 'en',
	methods: { passkeys: 1, password: false, sso: [], totp: false },
	name: 'Erika Beispiel',
	permissions: [],
	roles: ['board'],
	setupComplete: true,
};

describe('set introduction request schema', () => {
	it('accepts only the current version', () => {
		expect(setIntroductionRequestSchema.parse({ version: INTRODUCTION_VERSION })).toStrictEqual({
			version: INTRODUCTION_VERSION,
		});
		expect(() => setIntroductionRequestSchema.parse({ version: 0 })).toThrow();
		expect(() =>
			setIntroductionRequestSchema.parse({ version: INTRODUCTION_VERSION + 1 }),
		).toThrow();
	});
});

describe('anonymize request schema', () => {
	it('trims the reason', () => {
		expect(anonymizeRequestSchema.parse({ reason: '  Löschantrag vom 03.02.2027 ' })).toStrictEqual(
			{ reason: 'Löschantrag vom 03.02.2027' },
		);
	});

	it.each(['ab', '   ', 'x'.repeat(201)])('rejects the reason %j', (reason) => {
		expect(() => anonymizeRequestSchema.parse({ reason })).toThrow(/reason/u);
	});
});

describe('invite request schema', () => {
	it('normalizes an invitation', () => {
		expect(
			inviteRequestSchema.parse({
				email: ' Erika@Example.org ',
				name: ' Erika Beispiel ',
				roles: ['board'],
			}),
		).toStrictEqual({ email: 'erika@example.org', name: 'Erika Beispiel', roles: ['board'] });
	});

	it('rejects an invitation without roles, with an unknown role or with a duplicate role', () => {
		const base = { email: 'erika@example.org', name: 'Erika Beispiel' };

		expect(() => inviteRequestSchema.parse({ ...base, roles: [] })).toThrow();
		expect(() => inviteRequestSchema.parse({ ...base, roles: ['king'] })).toThrow();
		expect(() => inviteRequestSchema.parse({ ...base, roles: ['board', 'board'] })).toThrow();
		expect(() => setRolesRequestSchema.parse({ roles: ['board', 'board'] })).toThrow();
		expect(() => setRolesRequestSchema.parse({ roles: [] })).toThrow();
	});

	it('rejects an empty or overlong name', () => {
		const base = { email: 'erika@example.org', roles: ['board'] };

		expect(() => inviteRequestSchema.parse({ ...base, name: '   ' })).toThrow();
		expect(() => inviteRequestSchema.parse({ ...base, name: 'x'.repeat(101) })).toThrow();
	});
});

describe('accept invitation request schema', () => {
	it('accepts a 43 character url-safe token', () => {
		const token = `${'A'.repeat(42)}_`;

		expect(acceptInvitationRequestSchema.parse({ token })).toStrictEqual({ token });
	});

	it('rejects a malformed invitation token', () => {
		expect(() => acceptInvitationRequestSchema.parse({ token: 'A'.repeat(42) })).toThrow();
		expect(() => acceptInvitationRequestSchema.parse({ token: `${'A'.repeat(42)}+` })).toThrow();
	});
});

describe('create password request schema', () => {
	it('rejects a password shorter than 12 characters', () => {
		expect(() => createPasswordRequestSchema.parse({ password: 'x'.repeat(11) })).toThrow();
		expect(createPasswordRequestSchema.parse({ password: 'x'.repeat(12) })).toStrictEqual({
			password: 'x'.repeat(12),
		});
	});
});

describe('api error schema', () => {
	it('still accepts any error code string', () => {
		expect(apiErrorSchema.parse({ error: 'forbidden' })).toStrictEqual({ error: 'forbidden' });
	});

	it('lists the codes of the account routes', () => {
		expect(API_ERROR_CODES).toContain('password_exists');
		expect(API_ERROR_CODES).toContain('session_not_fresh');
	});

	it('lists the codes of the people routes', () => {
		expect(API_ERROR_CODES).toStrictEqual(
			expect.arrayContaining([
				'email_taken',
				'last_admin',
				'self_deactivation',
				'not_found',
				'person_deactivated',
				'person_active',
			]),
		);
	});
});

describe('the permissions of the signed-in person', () => {
	it('drops a permission it does not know, so an open older app survives a new one', () => {
		const permissions = ['amounts.read', 'later.permission', 'providers.manage'];

		expect(meResponseSchema.parse({ ...me, permissions }).permissions).toStrictEqual([
			'amounts.read',
			'providers.manage',
		]);
	});

	it.each([undefined, 'amounts.read', [1]])(
		'still refuses the malformed list %j',
		(permissions) => {
			expect(meResponseSchema.safeParse({ ...me, permissions }).success).toBe(false);
		},
	);
});

describe('the language of a person', () => {
	const invitation = { email: 'erika@example.org', name: 'Erika Beispiel', roles: ['board'] };

	it('accepts a known language on an invitation and leaves it optional', () => {
		expect(inviteRequestSchema.parse({ ...invitation, locale: 'en' })).toMatchObject({
			locale: 'en',
		});
		expect(inviteRequestSchema.parse({ ...invitation, locale: 'de' })).toMatchObject({
			locale: 'de',
		});
		expect(inviteRequestSchema.parse(invitation)).not.toHaveProperty('locale');
	});

	it('rejects an unknown language on an invitation', () => {
		expect(() => inviteRequestSchema.parse({ ...invitation, locale: 'xx' })).toThrow();
		expect(() => inviteRequestSchema.parse({ ...invitation, locale: '' })).toThrow();
	});

	it('knows a language request only with a known language', () => {
		expect(setLocaleRequestSchema.parse({ locale: 'de' })).toStrictEqual({ locale: 'de' });
		expect(setLocaleRequestSchema.parse({ locale: 'en' })).toStrictEqual({ locale: 'en' });
		expect(() => setLocaleRequestSchema.parse({ locale: 'xx' })).toThrow();
		expect(() => setLocaleRequestSchema.parse({})).toThrow();
	});

	it('answers a person and the signed-in person with a known language', () => {
		const person = {
			email: 'erika@example.org',
			id: me.id,
			invitationExpiresAt: null,
			locale: 'en',
			name: 'Erika Beispiel',
			roles: ['board'],
			state: 'active',
		};

		expect(personSchema.parse(person)).toStrictEqual(person);
		expect(meResponseSchema.parse(me)).toStrictEqual(me);
		expect(() => personSchema.parse({ ...person, locale: 'xx' })).toThrow();
		expect(() => meResponseSchema.parse({ ...me, locale: 'xx' })).toThrow();
		expect(() => meResponseSchema.parse({ ...me, locale: undefined })).toThrow();
	});

	it('drops a stray form of address from the signed-in person', () => {
		expect(meResponseSchema.parse({ ...me, formOfAddress: 'du' })).toStrictEqual(me);
	});
});
