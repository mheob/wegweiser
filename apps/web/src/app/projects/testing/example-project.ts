/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data is mutable */
import type { ProjectDetail, TaskSummary } from '@wegweiser/shared';

import { BOARD_ME } from '#/auth/testing/example-people';

const SECTIONS = {
	done: '33333333-3333-4333-8333-333333333333',
	progress: '22222222-2222-4222-8222-222222222222',
	todo: '11111111-1111-4111-8111-111111111111',
} as const;

const TASKS = {
	contractor: 'aaaaaaaa-0000-4000-8000-000000000003',
	gutter: 'aaaaaaaa-0000-4000-8000-000000000001',
	hedge: 'aaaaaaaa-0000-4000-8000-000000000002',
	lawn: 'aaaaaaaa-0000-4000-8000-000000000004',
} as const;

/**
 * @param id - The id of the task.
 * @param name - Its name.
 * @param changes - What differs from an open task of the first section.
 * @returns An invented task.
 */
function exampleTask(id: string, name: string, changes: Partial<TaskSummary> = {}): TaskSummary {
	return {
		attachmentCount: 0,
		commentCount: 0,
		completedAt: null,
		due: null,
		id,
		name,
		parentId: null,
		priority: 'none',
		responsible: [],
		sectionId: SECTIONS.todo,
		subtasks: { done: 0, total: 0 },
		...changes,
	};
}

/** An invented project with `write`: three open tasks and a done one. */
const EXAMPLE_PROJECT: ProjectDetail = {
	archived: false,
	id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11',
	level: 'write',
	name: 'Gartenpflege',
	sections: [
		{ id: SECTIONS.todo, name: 'Zu erledigen' },
		{ id: SECTIONS.progress, name: 'In Arbeit' },
		{ id: SECTIONS.done, name: 'Erledigt' },
	],
	tasks: [
		exampleTask(TASKS.gutter, 'Dachrinne reinigen', {
			due: '2000-01-15',
			priority: 'high',
			responsible: [{ kind: 'role', role: 'board' }],
			subtasks: { done: 1, total: 3 },
		}),
		exampleTask(TASKS.hedge, 'Hecke schneiden', {
			responsible: [
				{ kind: 'person', person: { active: true, id: BOARD_ME.id, name: 'Erika Beispiel' } },
			],
		}),
		exampleTask(TASKS.contractor, 'Angebot Gärtner einholen', {
			priority: 'low',
			responsible: [
				{
					kind: 'person',
					person: {
						active: false,
						id: 'bbbbbbbb-0000-4000-8000-000000000001',
						name: 'Max Muster',
					},
				},
				{
					kind: 'person',
					person: { active: false, id: 'bbbbbbbb-0000-4000-8000-000000000002', name: null },
				},
			],
			sectionId: SECTIONS.progress,
		}),
		exampleTask(TASKS.lawn, 'Rasen mähen', {
			completedAt: '2027-01-04T10:00:00.000Z',
			sectionId: SECTIONS.progress,
		}),
	],
};

export { EXAMPLE_PROJECT, exampleTask, SECTIONS, TASKS };
