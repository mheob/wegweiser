/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data is mutable */
import {
	type Attachment,
	type Comment,
	plainTextToRichText,
	type TaskDetail,
} from '@wegweiser/shared';

import { BOARD_ME } from '#/auth/testing/example-people';
import { EXAMPLE_PROJECT, exampleTask, SECTIONS, TASKS } from '#/projects/testing/example-project';

const ERIKA = { active: true, id: BOARD_ME.id, name: 'Erika Beispiel' };
const GONE = { active: false, id: 'bbbbbbbb-0000-4000-8000-000000000001', name: 'Max Muster' };
const CHILD_ID = 'aaaaaaaa-0000-4000-8000-000000000011';

/**
 * @param id - The id of the comment.
 * @param text - What it says.
 * @param changes - What differs from a comment of the signed-in person.
 * @returns An invented comment.
 */
function exampleComment(id: string, text: string, changes: Partial<Comment> = {}): Comment {
	const body = plainTextToRichText(text);
	if (body === null) throw new Error('a comment has text');
	return {
		author: ERIKA,
		body,
		createdAt: '2027-01-08T10:00:00.000Z',
		editedAt: null,
		id,
		...changes,
	};
}

/**
 * @param id - The id of the file.
 * @param name - Its name.
 * @param changes - What differs from a file of the signed-in person.
 * @returns An invented file of a task.
 */
function exampleAttachment(
	id: string,
	name: string,
	changes: Partial<Attachment> = {},
): Attachment {
	return {
		createdAt: '2027-01-08T10:00:00.000Z',
		id,
		name,
		size: 2048,
		uploader: ERIKA,
		...changes,
	};
}

/**
 * @param changes - What differs from the example.
 * @returns An invented task with `delete`, a sub-task and a history.
 */
function exampleDetail(changes: Partial<TaskDetail> = {}): TaskDetail {
	return {
		amountHistory: [],
		archived: false,
		attachmentCount: 0,
		attachments: [],
		attachmentsEnabled: true,
		children: [
			exampleTask(CHILD_ID, 'Laub entfernen', { parentId: TASKS.gutter, sectionId: null }),
		],
		commentCount: 0,
		comments: [],
		completedAt: null,
		completedBy: null,
		createdAt: '2027-01-04T10:00:00.000Z',
		createdBy: ERIKA,
		description: plainTextToRichText('Vor dem Winter.\nAngebot: https://example.org/angebot.'),
		due: '2027-01-15',
		fields: [],
		history: [
			{ actor: ERIKA, at: '2027-01-04T10:00:00.000Z', id: '1', kind: 'created' },
			{ actor: ERIKA, at: '2027-01-05T10:00:00.000Z', due: '2027-01-15', id: '2', kind: 'due' },
			{
				actor: ERIKA,
				at: '2027-01-06T10:00:00.000Z',
				id: '3',
				kind: 'section',
				section: 'Zu erledigen',
			},
			{
				actor: { ...GONE, name: null },
				at: '2027-01-07T10:00:00.000Z',
				due: null,
				id: '4',
				kind: 'due',
			},
		],
		id: TASKS.gutter,
		involved: [GONE],
		level: 'delete',
		name: 'Dachrinne reinigen',
		parentId: null,
		priority: 'high',
		projectId: EXAMPLE_PROJECT.id,
		responsible: [
			{ kind: 'person', person: GONE },
			{ kind: 'role', role: 'board' },
		],
		sectionId: SECTIONS.todo,
		subtasks: { done: 0, total: 1 },
		...changes,
	};
}

export { CHILD_ID, ERIKA, exampleAttachment, exampleComment, exampleDetail, GONE };
