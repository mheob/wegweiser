/* oxlint-disable typescript/prefer-readonly-parameter-types -- schemas and table rows are mutable types */
import { describe, expect, it } from 'vite-plus/test';

import {
	createTaskSchema,
	duplicateTaskSchema,
	moveTaskSchema,
	taskDetailSchema,
	updateTaskSchema,
} from '#/index';

const ID = '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11';
const OTHER_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

function richText(text: string): object {
	return { content: [{ content: [{ text, type: 'text' }], type: 'paragraph' }], type: 'doc' };
}

describe('duplicate task schema', () => {
	it('takes a section, lowercased, or nothing', () => {
		expect(duplicateTaskSchema.parse({ sectionId: ID.toUpperCase() })).toStrictEqual({
			sectionId: ID,
		});
		expect(duplicateTaskSchema.parse({})).toStrictEqual({});
	});

	it('rejects another field or an invalid id', () => {
		expect(duplicateTaskSchema.safeParse({ name: 'Dach prüfen' }).success).toBe(false);
		expect(duplicateTaskSchema.safeParse({ sectionId: 'abc' }).success).toBe(false);
	});
});

describe('create task schema', () => {
	it('takes a section for a task and a parent for a sub-task', () => {
		expect(createTaskSchema.parse({ name: ' Dach prüfen ', sectionId: ID })).toStrictEqual({
			name: 'Dach prüfen',
			sectionId: ID,
		});
		expect(createTaskSchema.parse({ name: 'Angebot holen', parentId: ID })).toStrictEqual({
			name: 'Angebot holen',
			parentId: ID,
		});
	});

	it('rejects both a section and a parent', () => {
		const body = { name: 'Dach prüfen', parentId: OTHER_ID, sectionId: ID };

		expect(createTaskSchema.safeParse(body).success).toBe(false);
	});

	it('rejects neither a section nor a parent', () => {
		expect(createTaskSchema.safeParse({ name: 'Dach prüfen' }).success).toBe(false);
	});

	it.each(['', '   ', 'a'.repeat(201)])('rejects the name %j', (name) => {
		expect(createTaskSchema.safeParse({ name, sectionId: ID }).success).toBe(false);
	});
});

describe('ids and texts the database takes', () => {
	const upper = ID.toUpperCase();

	it('lowercases the section, the parent and the target section', () => {
		expect(createTaskSchema.parse({ name: 'A', sectionId: upper })).toStrictEqual({
			name: 'A',
			sectionId: ID,
		});
		expect(createTaskSchema.parse({ name: 'A', parentId: upper })).toStrictEqual({
			name: 'A',
			parentId: ID,
		});
		expect(moveTaskSchema.parse({ index: 0, sectionId: upper })).toStrictEqual({
			index: 0,
			sectionId: ID,
		});
	});

	it.each([
		['the year 0000', { due: '0000-01-01' }],
		['a null character in the name', { name: 'a\u0000b' }],
		['a null character in the description', { description: richText('a\u0000b') }],
	])('rejects %s', (_case, body) => {
		expect(updateTaskSchema.safeParse(body).success).toBe(false);
	});

	it('rejects a null character in the name of a new task', () => {
		expect(createTaskSchema.safeParse({ name: 'a\u0000b', sectionId: ID }).success).toBe(false);
	});
});

describe('update task schema', () => {
	it('trims the name and keeps only the fields sent', () => {
		expect(updateTaskSchema.parse({ name: '  Dach prüfen  ' })).toStrictEqual({
			name: 'Dach prüfen',
		});
		expect(updateTaskSchema.parse({ due: null })).toStrictEqual({ due: null });
	});

	it('takes every field', () => {
		const body = {
			description: richText('Zeile 1'),
			due: '2028-02-29',
			involved: [ID],
			name: 'a'.repeat(200),
			priority: 'high',
			responsible: [
				{ id: ID, kind: 'person' },
				{ kind: 'role', role: 'house_staff' },
			],
		};

		expect(updateTaskSchema.parse(body)).toStrictEqual(body);
	});

	it.each([
		['nothing', {}],
		['an unknown field only', { color: 'red' }],
		['a day that does not exist', { due: '2027-02-30' }],
		['a 201-character name', { name: 'a'.repeat(201) }],
		['an empty name', { name: ' ' }],
		['a too long description', { description: richText('a'.repeat(10_001)) }],
		['a description as plain text', { description: 'a' }],
		['an unknown priority', { priority: 'urgent' }],
		['a role that cannot be assigned', { responsible: [{ kind: 'role', role: 'admin' }] }],
		[
			'a person responsible twice',
			{
				responsible: [
					{ id: ID, kind: 'person' },
					{ id: ID, kind: 'person' },
				],
			},
		],
		['a person involved twice', { involved: [ID, ID] }],
	])('rejects %s', (_case, body) => {
		expect(updateTaskSchema.safeParse(body).success).toBe(false);
	});
});

describe('person ids of a task', () => {
	const upper = ID.toUpperCase();

	it('are lowercased', () => {
		const body = { involved: [upper], responsible: [{ id: upper, kind: 'person' }] };

		expect(updateTaskSchema.parse(body)).toStrictEqual({
			involved: [ID],
			responsible: [{ id: ID, kind: 'person' }],
		});
	});

	it('refuses a person responsible twice in different case', () => {
		const responsible = [
			{ id: upper, kind: 'person' },
			{ id: ID, kind: 'person' },
		];

		expect(updateTaskSchema.safeParse({ responsible }).success).toBe(false);
	});

	it('refuses a person involved twice in different case', () => {
		expect(updateTaskSchema.safeParse({ involved: [upper, ID] }).success).toBe(false);
	});
});

describe('move task schema', () => {
	it('takes an index, with or without a section', () => {
		expect(moveTaskSchema.parse({ index: 0 })).toStrictEqual({ index: 0 });
		expect(moveTaskSchema.parse({ index: 3, sectionId: ID })).toStrictEqual({
			index: 3,
			sectionId: ID,
		});
	});

	it.each([-1, 1.5])('rejects the index %j', (index) => {
		expect(moveTaskSchema.safeParse({ index }).success).toBe(false);
	});
});

describe('task detail schema', () => {
	const person = { active: false, id: ID, name: null };
	const summary = {
		attachmentCount: 1,
		commentCount: 1,
		completedAt: null,
		due: '2027-03-01',
		id: OTHER_ID,
		name: 'Dach prüfen',
		parentId: null,
		priority: 'none',
		responsible: [
			{ kind: 'person', person },
			{ kind: 'role', role: 'board' },
		],
		sectionId: ID,
		subtasks: { done: 0, total: 0 },
	};
	const detail = {
		...summary,
		amountHistory: [
			{
				actor: person,
				after: 12_345,
				at: '2027-02-03T16:00:00.000Z',
				before: null,
				field: 'Kosten',
				id: '7',
			},
		],
		archived: false,
		attachments: [
			{
				createdAt: '2027-02-03T10:00:00.000Z',
				id: ID,
				name: 'Angebot.pdf',
				size: 1024,
				uploader: person,
			},
		],
		attachmentsEnabled: true,
		children: [summary],
		comments: [
			{
				author: person,
				// Over the write limits too.
				body: richText('a'.repeat(10_001)),
				createdAt: '2027-02-03T10:00:00.000Z',
				editedAt: null,
				id: OTHER_ID,
			},
		],
		completedBy: null,
		createdAt: '2027-02-03T10:00:00.000Z',
		createdBy: person,
		// Over the write limits, which reading does not have.
		description: richText('a'.repeat(10_001)),
		fields: [
			{ id: ID, name: 'Hersteller', type: 'text', value: 'Muster GmbH' },
			{ id: OTHER_ID, name: 'Kosten', type: 'amount', value: 12_345 },
		],
		history: [
			{ actor: person, at: '2027-02-03T10:00:00.000Z', id: '1', kind: 'created' },
			{
				actor: person,
				at: '2027-02-03T11:00:00.000Z',
				author: person,
				id: '2',
				kind: 'commentDeleted',
			},
			{
				actor: person,
				at: '2027-02-03T12:00:00.000Z',
				file: 'Angebot.pdf',
				id: '3',
				kind: 'attachmentAdded',
			},
			{
				actor: person,
				at: '2027-02-03T13:00:00.000Z',
				file: null,
				id: '4',
				kind: 'attachmentRemoved',
			},
			{
				actor: person,
				at: '2027-02-03T14:00:00.000Z',
				fieldName: 'Hersteller',
				id: '5',
				kind: 'field',
			},
			{ actor: person, at: '2027-02-03T15:00:00.000Z', fieldName: null, id: '6', kind: 'field' },
		],
		involved: [person],
		level: 'write',
		projectId: ID,
	};

	it('accepts a task with its sub-tasks and history', () => {
		expect(taskDetailSchema.parse(detail)).toStrictEqual(detail);
	});

	it.each(['amountHistory', 'fields'])('always says what the task has in %s', (key) => {
		expect(taskDetailSchema.safeParse({ ...detail, [key]: [] }).success).toBe(true);
		expect(taskDetailSchema.safeParse({ ...detail, [key]: undefined }).success).toBe(false);
	});

	it('knows no deletion in the history of a task', () => {
		const history = [{ ...detail.history[0], kind: 'deleted' }];

		expect(taskDetailSchema.safeParse({ ...detail, history }).success).toBe(false);
	});
});
