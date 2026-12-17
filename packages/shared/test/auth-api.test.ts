import { describe, expect, it } from 'vite-plus/test';

import {
	API_ERROR_CODES,
	acceptInvitationRequestSchema,
	apiErrorSchema,
	createPasswordRequestSchema,
	inviteRequestSchema,
	setRolesRequestSchema,
} from '#/index';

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
