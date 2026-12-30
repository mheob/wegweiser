import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import type { Db } from '#/db/client';
import { createProjectsRepository } from '#/db/projects-repository';
import {
	projects,
	sections,
	taskAssignees,
	taskEvents,
	taskParticipants,
	tasks,
	users,
} from '#/db/schema';
import { createTasksRepository } from '#/db/tasks-repository';
import { becomeAppRole, failureOf } from '#test/db-roles';
import { createTestDb } from '#test/test-db';

interface Fixture {
	readonly userId: string;
	readonly projectId: string;
	readonly sectionId: string;
	readonly taskId: string;
}

/**
 * @param db - The test database.
 * @returns A person with a project, a section and a task in it.
 */
async function seed(db: Db): Promise<Fixture> {
	const [{ id: userId }] = await db
		.insert(users)
		.values({ email: 'erika@example.org', name: 'Erika Beispiel' })
		.returning({ id: users.id });
	const [{ id: projectId }] = await db
		.insert(projects)
		.values({ createdBy: userId, name: 'Beispielprojekt' })
		.returning({ id: projects.id });
	const [{ id: sectionId }] = await db
		.insert(sections)
		.values({ name: 'Zu erledigen', position: 0, projectId })
		.returning({ id: sections.id });
	const [{ id: taskId }] = await db
		.insert(tasks)
		.values({ createdBy: userId, name: 'Beispielaufgabe', position: 0, projectId, sectionId })
		.returning({ id: tasks.id });
	return { projectId, sectionId, taskId, userId };
}

describe('project and task tables, as the app role', () => {
	let db: Db;
	let fixture: Fixture;

	beforeEach(async () => {
		db = await createTestDb();
		await becomeAppRole(db);
		fixture = await seed(db);
	});

	it('refuses a task with both or neither of a section and a parent', async () => {
		const { projectId, sectionId, taskId, userId } = fixture;
		const task = { createdBy: userId, name: 'Beispiel', position: 0, projectId };

		await expect(
			failureOf(async () => db.insert(tasks).values({ ...task, parentId: taskId, sectionId })),
		).resolves.toContain('tasks_place_check');
		await expect(failureOf(async () => db.insert(tasks).values(task))).resolves.toContain(
			'tasks_place_check',
		);
	});

	it('refuses an assignee with both or neither of a person and a role', async () => {
		const { taskId, userId } = fixture;

		await expect(
			failureOf(async () => db.insert(taskAssignees).values({ role: 'board', taskId, userId })),
		).resolves.toContain('task_assignees_holder_check');
		await expect(
			failureOf(async () => db.insert(taskAssignees).values({ taskId })),
		).resolves.toContain('task_assignees_holder_check');
	});

	it('refuses the same assignee or participant twice on a task', async () => {
		const { taskId, userId } = fixture;
		await db.insert(taskAssignees).values([
			{ taskId, userId },
			{ role: 'board', taskId },
		]);
		await db.insert(taskParticipants).values({ taskId, userId });

		await expect(
			failureOf(async () => db.insert(taskAssignees).values({ taskId, userId })),
		).resolves.toContain('task_assignees_user_unique');
		await expect(
			failureOf(async () => db.insert(taskAssignees).values({ role: 'board', taskId })),
		).resolves.toContain('task_assignees_role_unique');
		await expect(
			failureOf(async () => db.insert(taskParticipants).values({ taskId, userId })),
		).resolves.toContain('task_participants');
	});

	it('refuses values outside their lists', async () => {
		const { projectId, sectionId, taskId, userId } = fixture;
		// Raw SQL: the types of the tables already refuse these values.
		const inserts = {
			project_person_levels_level_check: sql`insert into project_person_levels (project_id, user_id, level)
				values (${projectId}, ${userId}, 'all')`,
			project_role_levels_level_check: sql`insert into project_role_levels (project_id, role, level)
				values (${projectId}, 'board', 'all')`,
			project_role_levels_role_check: sql`insert into project_role_levels (project_id, role, level)
				values (${projectId}, 'nobody', 'write')`,
			task_assignees_role_check: sql`insert into task_assignees (task_id, role)
				values (${taskId}, 'admin')`,
			task_events_kind_check: sql`insert into task_events (project_id, task_id, actor_id, kind)
				values (${projectId}, ${taskId}, ${userId}, 'renamed')`,
			tasks_priority_check: sql`insert into tasks
				(project_id, section_id, name, position, created_by, priority)
				values (${projectId}, ${sectionId}, 'Beispiel', 1, ${userId}, 'urgent')`,
		};

		const failures = await Promise.all(
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's query object
			Object.values(inserts).map(async (insert) => failureOf(async () => db.execute(insert))),
		);

		expect(failures).toStrictEqual(
			Object.keys(inserts).map((constraint): unknown => expect.stringContaining(constraint)),
		);
	});

	it('takes the events of attached files', async () => {
		const { projectId, taskId, userId } = fixture;

		await db.insert(taskEvents).values([
			{ actorId: userId, kind: 'attachmentAdded', projectId, taskId },
			{ actorId: userId, kind: 'attachmentRemoved', projectId, taskId },
		]);

		await expect(db.select().from(taskEvents)).resolves.toHaveLength(2);
	});

	it('removes sub-tasks, assignees and participants with a task and keeps its events', async () => {
		const { projectId, taskId, userId } = fixture;
		const [{ id: subtaskId }] = await db
			.insert(tasks)
			.values({ createdBy: userId, name: 'Teilschritt', parentId: taskId, position: 0, projectId })
			.returning({ id: tasks.id });
		await db.insert(taskAssignees).values([
			{ taskId, userId },
			{ taskId: subtaskId, userId },
		]);
		await db.insert(taskParticipants).values([
			{ taskId, userId },
			{ taskId: subtaskId, userId },
		]);
		await db.insert(taskEvents).values([
			{ actorId: userId, kind: 'created', projectId, taskId },
			{ actorId: userId, kind: 'created', projectId, taskId: subtaskId },
		]);

		await db.delete(tasks).where(eq(tasks.id, taskId));
		await db.insert(taskEvents).values({
			actorId: userId,
			data: { name: 'Beispielaufgabe' },
			kind: 'deleted',
			projectId,
			taskId,
		});

		await expect(db.select().from(tasks)).resolves.toStrictEqual([]);
		await expect(db.select().from(taskAssignees)).resolves.toStrictEqual([]);
		await expect(db.select().from(taskParticipants)).resolves.toStrictEqual([]);
		await expect(db.select().from(taskEvents)).resolves.toHaveLength(3);
	});

	it.each([
		['projects', createProjectsRepository],
		['tasks', createTasksRepository],
	])('rolls the transaction of the %s repository back after an error', async (_, create) => {
		const { userId } = fixture;

		await expect(
			create(db).transaction(async (_repository, tx) => {
				await tx.insert(projects).values({ createdBy: userId, name: 'Verworfen' });
				throw new Error('stop');
			}),
		).rejects.toThrow('stop');
		await expect(db.select().from(projects)).resolves.toHaveLength(1);
	});
});
