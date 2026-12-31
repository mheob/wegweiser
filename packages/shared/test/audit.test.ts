import { describe, expect, it } from 'vite-plus/test';

import {
	AUDIT_DATA_SCHEMAS,
	type AuditEntry,
	auditEntrySchema,
	auditListQuerySchema,
} from '#/audit';

const ROLE_CHANGE: AuditEntry = {
	action: 'user.roles_changed',
	actor: null,
	correctsId: null,
	data: { after: ['board'], before: ['property_management'] },
	id: '12',
	occurredAt: '2027-02-03T10:00:00.000Z',
	reason: null,
	subject: { id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11', name: 'Max Muster', type: 'user' },
};

describe('audit entry schema', () => {
	it('accepts a role change entry', () => {
		expect(auditEntrySchema.parse(ROLE_CHANGE)).toStrictEqual(ROLE_CHANGE);
	});

	it('rejects data that does not match the action', () => {
		expect(() => auditEntrySchema.parse({ ...ROLE_CHANGE, data: { roles: ['board'] } })).toThrow(
			/before/u,
		);
	});

	it('rejects an unknown role', () => {
		const entry = { ...ROLE_CHANGE, action: 'user.invited', data: { roles: ['mayor'] } };

		expect(() => auditEntrySchema.parse(entry)).toThrow(/roles/u);
	});

	it('rejects extra data', () => {
		const entry = { ...ROLE_CHANGE, action: 'user.deactivated', data: { note: 'x' } };

		expect(() => auditEntrySchema.parse(entry)).toThrow(/note/u);
	});
});

describe('audit list query schema', () => {
	it('takes an id, or none for the first page', () => {
		expect(auditListQuerySchema.parse({ before: '42' })).toStrictEqual({ before: '42' });
		expect(auditListQuerySchema.parse({})).toStrictEqual({});
	});

	it.each(['', '-1', '1; drop', '99999999999999999999'])('rejects %j', (before) => {
		expect(() => auditListQuerySchema.parse({ before })).toThrow(/before/u);
	});
});

describe('the audit data of an amount', () => {
	const schema = AUDIT_DATA_SCHEMAS['task.amount_changed'];
	const field = '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11';

	it('holds the field and the cents before and after', () => {
		const set = { after: 123_456, before: null, field };
		const removed = { after: null, before: -500, field };

		expect(schema.parse(set)).toStrictEqual(set);
		expect(schema.parse(removed)).toStrictEqual(removed);
	});

	it.each([
		['a name', { after: 1, before: null, field, name: 'Kosten' }],
		['a part of a cent', { after: 1.5, before: null, field }],
		['a missing side', { after: 1, field }],
		['a field that is no id', { after: 1, before: null, field: 'Kosten' }],
	])('refuses %s', (_case, data) => {
		expect(schema.safeParse(data).success).toBe(false);
	});
});
