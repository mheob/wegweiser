/* oxlint-disable typescript/prefer-readonly-parameter-types -- schemas and table rows are mutable types */
import { describe, expect, it } from 'vite-plus/test';

import {
	API_ERROR_CODES,
	API_PATHS,
	AUDIT_DATA_SCHEMAS,
	createProjectSchema,
	createSectionSchema,
	deleteSectionSchema,
	renameProjectSchema,
	rightsResponseSchema,
	setRightsSchema,
	updateSectionSchema,
} from '#/index';

const ID = '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11';

describe.each([
	['create project', createProjectSchema],
	['rename project', renameProjectSchema],
	['create section', createSectionSchema],
])('%s schema', (_name, schema) => {
	it('trims the name', () => {
		expect(schema.parse({ name: ' Dach ' })).toStrictEqual({ name: 'Dach' });
		expect(schema.parse({ name: 'a'.repeat(100) })).toStrictEqual({ name: 'a'.repeat(100) });
	});

	it.each(['', '  ', 'a'.repeat(101), 'a\u0000b'])('rejects the name %j', (name) => {
		expect(schema.safeParse({ name }).success).toBe(false);
	});
});

describe('section schemas', () => {
	it('takes a new name or place', () => {
		expect(updateSectionSchema.parse({ index: 2 })).toStrictEqual({ index: 2 });
		expect(updateSectionSchema.parse({ name: ' Neu ' })).toStrictEqual({ name: 'Neu' });
		expect(updateSectionSchema.safeParse({ index: -1 }).success).toBe(false);
	});

	it('names where the tasks of a deleted section go, or says nowhere', () => {
		expect(deleteSectionSchema.parse({ moveTo: ID })).toStrictEqual({ moveTo: ID });
		expect(deleteSectionSchema.parse({ moveTo: null })).toStrictEqual({ moveTo: null });
		expect(deleteSectionSchema.safeParse({}).success).toBe(false);
	});
});

describe('set rights schema', () => {
	const rights = {
		people: [{ id: ID, level: 'write' }],
		roles: { admin: 'manage', board: 'delete', house_staff: null },
	};

	it('takes levels of roles and people', () => {
		expect(setRightsSchema.parse(rights)).toStrictEqual(rights);
	});

	it.each(['delete', null])('rejects the admin level %j', (admin) => {
		const body = { ...rights, roles: { admin } };

		expect(setRightsSchema.safeParse(body).success).toBe(false);
	});

	it('rejects a person twice', () => {
		const people = [
			{ id: ID, level: 'write' },
			{ id: ID, level: 'read' },
		];

		expect(setRightsSchema.safeParse({ ...rights, people }).success).toBe(false);
	});

	it('lowercases person ids, so a different case is the same person', () => {
		const upper = ID.toUpperCase();
		const people = [{ id: upper, level: 'write' }];

		expect(setRightsSchema.parse({ ...rights, people }).people).toStrictEqual(rights.people);
		expect(
			setRightsSchema.safeParse({ ...rights, people: [...people, ...rights.people] }).success,
		).toBe(false);
	});

	it('rejects an unknown role', () => {
		const body = { ...rights, roles: { mayor: 'read' } };

		expect(setRightsSchema.safeParse(body).success).toBe(false);
	});
});

describe('rights response schema', () => {
	it('names the people with an exception', () => {
		const body = {
			people: [{ level: 'read', person: { active: true, id: ID, name: 'Erika Beispiel' } }],
			roles: { admin: 'manage' },
		};

		expect(rightsResponseSchema.parse(body)).toStrictEqual(body);
	});
});

describe('the audit data of projects', () => {
	const levels = { people: [{ id: ID, level: 'read' }], roles: { board: 'delete', owner: null } };

	it.each(['project.created', 'project.renamed', 'project.archived', 'project.restored'] as const)(
		'%s holds nothing',
		(action) => {
			expect(AUDIT_DATA_SCHEMAS[action].parse({})).toStrictEqual({});
			expect(AUDIT_DATA_SCHEMAS[action].safeParse({ name: 'Dach' }).success).toBe(false);
		},
	);

	it('records the rights before and after a change, people as ids', () => {
		const data = { after: levels, before: { people: [], roles: {} } };

		expect(AUDIT_DATA_SCHEMAS['project.rights_changed'].parse(data)).toStrictEqual(data);
	});

	it.each([
		['a name of a person', { ...levels, people: [{ id: ID, level: 'read', name: 'Erika' }] }],
		['an extra field', { ...levels, name: 'Dach' }],
	])('rejects %s in the rights', (_case, after) => {
		const data = { after, before: levels };

		expect(AUDIT_DATA_SCHEMAS['project.rights_changed'].safeParse(data).success).toBe(false);
	});
});

describe('the api of projects', () => {
	it('has its paths and error codes', () => {
		expect(API_PATHS).toMatchObject({
			projects: '/api/projects',
			sections: '/api/sections',
			tasks: '/api/tasks',
		});
		expect(API_ERROR_CODES).toStrictEqual(
			expect.arrayContaining([
				'project_archived',
				'last_section',
				'section_not_empty',
				'not_assignable',
			]),
		);
	});
});
