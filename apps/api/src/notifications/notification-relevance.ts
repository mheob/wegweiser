import type { Db } from '#/db/client';
import type { PendingDelivery } from '#/db/notification-delivery';
import { createProjectsRepository } from '#/db/projects-repository';
import { createTasksRepository } from '#/db/tasks-repository';
import { taskAssignedSchema, taskDueSchema } from '#/notifications/notification-kinds';
import { responsiblePeople } from '#/tasks/task-notifications';

// Whether a notification still concerns its recipient when it is sent.

/** What the check needs of a delivery. */
type Checked = Pick<PendingDelivery, 'data' | 'id' | 'kind' | 'recipientId'>;

/** A task that is still to be done, as it is now. */
interface OpenTask {
	readonly due: string | null;
	readonly responsible: ReadonlySet<string>;
}

/**
 * @param db - The database.
 * @param taskId - A task.
 * @returns The task, or `null` when it is deleted or done or its project is archived.
 */
async function openTask(db: Db, taskId: string): Promise<OpenTask | null> {
	const task = await createTasksRepository(db).findById(taskId);
	if (task?.completedAt !== null) return null;
	const project = await createProjectsRepository(db).findById(task.projectId);
	if (project?.archivedAt !== null) return null;
	return { due: task.due, responsible: new Set(await responsiblePeople(db, task)) };
}

/**
 * @param delivery - A delivery about a task.
 * @returns The task, and the due date a reminder is about.
 */
function aboutOf(delivery: Checked): { taskId: string; due?: string } | null {
	if (delivery.kind === 'task.assigned') return taskAssignedSchema.parse(delivery.data);
	if (delivery.kind === 'task.due') return taskDueSchema.parse(delivery.data);
	return null;
}

/**
 * @param db - The database.
 * @param deliveries - Deliveries about to be sent.
 * @returns Every task they are about, each read once.
 */
async function tasksOf(
	db: Db,
	deliveries: readonly Checked[],
): Promise<Map<string, OpenTask | null>> {
	const found = new Map<string, OpenTask | null>();
	const ids = deliveries.flatMap((delivery: Checked) => aboutOf(delivery)?.taskId ?? []);
	for (const taskId of new Set(ids)) {
		// oxlint-disable-next-line no-await-in-loop -- one query after another
		found.set(taskId, await openTask(db, taskId));
	}
	return found;
}

/**
 * @param delivery - A delivery.
 * @param tasks - The tasks of the deliveries.
 * @returns Whether it no longer concerns its recipient.
 */
function isIrrelevant(delivery: Checked, tasks: ReadonlyMap<string, OpenTask | null>): boolean {
	const about = aboutOf(delivery);
	if (about === null) return false;
	const task = tasks.get(about.taskId);
	if (task?.responsible.has(delivery.recipientId) !== true) return true;
	return about.due !== undefined && about.due !== task.due;
}

/**
 * A delivery about a task is irrelevant when the task is deleted or done, its project is archived,
 * the recipient has no access or is no longer responsible, or a reminder's date is not the task's
 * any more. Other kinds are always relevant.
 *
 * @param db - The database.
 * @param deliveries - Deliveries about to be sent.
 * @returns The ids of the irrelevant ones.
 */
async function irrelevantDeliveries(db: Db, deliveries: readonly Checked[]): Promise<Set<string>> {
	const tasks = await tasksOf(db, deliveries);
	const irrelevant = deliveries.filter((delivery: Checked) => isIrrelevant(delivery, tasks));
	return new Set(irrelevant.map(({ id }: Checked) => id));
}

export { irrelevantDeliveries };
