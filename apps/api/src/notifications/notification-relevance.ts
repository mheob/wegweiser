import type { Db } from '#/db/client';
import type { PendingDelivery } from '#/db/notification-delivery';
import { type CandidateRecord, createProjectsRepository } from '#/db/projects-repository';
import { type TaskRecord, createTasksRepository } from '#/db/tasks-repository';
import {
	taskAssignedSchema,
	taskCommentedSchema,
	taskDueSchema,
} from '#/notifications/notification-kinds';
import { assignableIn, responsibleFor } from '#/tasks/task-notifications';

// Whether a notification still concerns its recipient when it is sent.

/** What the check needs of a delivery. */
type Checked = Pick<PendingDelivery, 'data' | 'id' | 'kind' | 'recipientId'>;

/** A task in a project that is not archived, as it is now. */
interface LiveTask {
	readonly done: boolean;
	readonly due: string | null;
	readonly responsible: ReadonlySet<string>;
	/** Who has access to its project. */
	readonly access: ReadonlySet<string>;
}

/**
 * @param delivery - A delivery about a task.
 * @returns The task, and the due date a reminder is about. `null` for another kind and for data that
 *   cannot be read: such a delivery counts as relevant, so writing its mail fails and records the
 *   attempt for its recipient only, instead of stopping the run for everyone.
 */
function aboutOf(delivery: Checked): { taskId: string; due?: string } | null {
	if (delivery.kind === 'task.commented') {
		return taskCommentedSchema.safeParse(delivery.data).data ?? null;
	}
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
 * @returns The tasks they are about, each read once: not deleted, in a project that is not archived.
 */
async function liveTasks(db: Db, deliveries: readonly Checked[]): Promise<Map<string, LiveTask>> {
	const ids = deliveries.flatMap((delivery: Checked) => aboutOf(delivery)?.taskId ?? []);
	if (ids.length === 0) return new Map();
	const found = await createTasksRepository(db).findByIds([...new Set(ids)]);
	const projectIds = new Set(found.map((task: TaskRecord) => task.projectId));
	const active = await activeAmong(db, [...projectIds]);
	const live = found.filter((task: TaskRecord) => active.has(task.projectId));
	const responsible = await responsibleFor(db, live);
	const candidates = await assignableIn(db, [...active]);
	const access = new Map(
		[...candidates].map(([projectId, entries]: readonly [string, readonly CandidateRecord[]]) => [
			projectId,
			new Set(entries.map((entry: Readonly<CandidateRecord>) => entry.person.id)),
		]),
	);
	return new Map(
		live.map(({ completedAt, due, id, projectId }: TaskRecord) => [
			id,
			{
				access: access.get(projectId) ?? new Set<string>(),
				done: completedAt !== null,
				due,
				responsible: new Set(responsible.get(id)),
			},
		]),
	);
}

/**
 * @param delivery - A delivery.
 * @param tasks - The tasks of the deliveries.
 * @returns Whether it no longer concerns its recipient.
 */
function isIrrelevant(delivery: Checked, tasks: ReadonlyMap<string, LiveTask>): boolean {
	const about = aboutOf(delivery);
	if (about === null) return false;
	const task = tasks.get(about.taskId);
	if (task === undefined) return true;
	// A comment concerns everyone who can still read it, even on a task that is done.
	if (delivery.kind === 'task.commented') return !task.access.has(delivery.recipientId);
	if (task.done || !task.responsible.has(delivery.recipientId)) return true;
	return about.due !== undefined && about.due !== task.due;
}

/**
 * A delivery about a task is irrelevant when the task is deleted, its project is archived or the
 * recipient has no access. One about an assignment or a due date is also irrelevant when the task is
 * done, the recipient is no longer responsible, or a reminder's date is not the task's any more.
 * Other kinds are always relevant.
 *
 * @param db - The database.
 * @param deliveries - Deliveries about to be sent.
 * @returns The ids of the irrelevant ones.
 */
async function irrelevantDeliveries(db: Db, deliveries: readonly Checked[]): Promise<Set<string>> {
	const tasks = await liveTasks(db, deliveries);
	const irrelevant = deliveries.filter((delivery: Checked) => isIrrelevant(delivery, tasks));
	return new Set(irrelevant.map(({ id }: Checked) => id));
}

export { irrelevantDeliveries };
