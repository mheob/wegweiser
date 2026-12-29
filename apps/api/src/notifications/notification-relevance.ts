import type { Db } from '#/db/client';
import type { PendingDelivery } from '#/db/notification-delivery';
import { createProjectsRepository } from '#/db/projects-repository';
import { type TaskRecord, createTasksRepository } from '#/db/tasks-repository';
import { taskAssignedSchema, taskDueSchema } from '#/notifications/notification-kinds';
import { responsibleFor } from '#/tasks/task-notifications';

// Whether a notification still concerns its recipient when it is sent.

/** What the check needs of a delivery. */
type Checked = Pick<PendingDelivery, 'data' | 'id' | 'kind' | 'recipientId'>;

/** A task that is still to be done, as it is now. */
interface OpenTask {
	readonly due: string | null;
	readonly responsible: ReadonlySet<string>;
}

/**
 * @param delivery - A delivery about a task.
 * @returns The task, and the due date a reminder is about. `null` for another kind and for data that
 *   cannot be read: such a delivery counts as relevant, so writing its mail fails and records the
 *   attempt for its recipient only, instead of stopping the run for everyone.
 */
function aboutOf(delivery: Checked): { taskId: string; due?: string } | null {
	if (delivery.kind === 'task.assigned') {
		return taskAssignedSchema.safeParse(delivery.data).data ?? null;
	}
	if (delivery.kind === 'task.due') return taskDueSchema.safeParse(delivery.data).data ?? null;
	return null;
}

/**
 * @param db - The database.
 * @param projectIds - Projects, without repeats.
 * @returns Those of them that exist and are not archived.
 */
async function activeAmong(db: Db, projectIds: readonly string[]): Promise<Set<string>> {
	const projects = createProjectsRepository(db);
	const active = new Set<string>();
	for (const projectId of projectIds) {
		// oxlint-disable-next-line no-await-in-loop -- one query after another
		const project = await projects.findById(projectId);
		if (project?.archivedAt === null) active.add(projectId);
	}
	return active;
}

/**
 * @param db - The database.
 * @param deliveries - Deliveries about to be sent.
 * @returns The tasks they are about that are still to be done, each read once: neither deleted nor
 *   done, in a project that is not archived.
 */
async function openTasks(db: Db, deliveries: readonly Checked[]): Promise<Map<string, OpenTask>> {
	const ids = deliveries.flatMap((delivery: Checked) => aboutOf(delivery)?.taskId ?? []);
	if (ids.length === 0) return new Map();
	const found = await createTasksRepository(db).findByIds([...new Set(ids)]);
	const open = found.filter((task: TaskRecord) => task.completedAt === null);
	const projectIds = new Set(open.map((task: TaskRecord) => task.projectId));
	const active = await activeAmong(db, [...projectIds]);
	const pending = open.filter((task: TaskRecord) => active.has(task.projectId));
	const responsible = await responsibleFor(db, pending);
	return new Map(
		pending.map(({ due, id }: TaskRecord) => [
			id,
			{ due, responsible: new Set(responsible.get(id)) },
		]),
	);
}

/**
 * @param delivery - A delivery.
 * @param tasks - The tasks of the deliveries.
 * @returns Whether it no longer concerns its recipient.
 */
function isIrrelevant(delivery: Checked, tasks: ReadonlyMap<string, OpenTask>): boolean {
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
	const tasks = await openTasks(db, deliveries);
	const irrelevant = deliveries.filter((delivery: Checked) => isIrrelevant(delivery, tasks));
	return new Set(irrelevant.map(({ id }: Checked) => id));
}

export { irrelevantDeliveries };
