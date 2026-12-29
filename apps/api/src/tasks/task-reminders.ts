import { Inject, Injectable } from '@nestjs/common';

import { DB, type Db } from '#/db/client';
import { notifyAll, remindersOf } from '#/db/notifications';
import { createTasksRepository } from '#/db/tasks-repository';
import {
	DIGEST_LOCAL_HOUR,
	berlinDate,
	berlinDigestCutoff,
	berlinHour,
} from '#/notifications/berlin-time';
import { responsibleFor } from '#/tasks/task-notifications';

/** A task that is due, as far as its reminder goes. */
interface DueTask {
	readonly id: string;
	readonly name: string;
}

/** A reminder that was created before. */
interface Reminded {
	readonly taskId: string;
	readonly recipientId: string;
}

/** Reminds the responsible people of a task on the day it is due. */
@Injectable()
class TaskReminders {
	public constructor(@Inject(DB) private readonly db: Db) {}

	/**
	 * Creates the reminders that are missing for today, from 07:00 in Berlin on: one per person,
	 * open task and date. They are due just before the end of today's digest, so that it holds them.
	 *
	 * @param now - The time of the run.
	 * @returns The ids of the notifications, for `NotificationDispatcher.sendNow`.
	 */
	public async create(now: Readonly<Date>): Promise<string[]> {
		if (berlinHour(now) < DIGEST_LOCAL_HOUR) return [];
		const due = berlinDate(now);
		const dueAt = new Date(berlinDigestCutoff(now).getTime() - 1);
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
		return this.db.transaction(async (tx) => {
			const tasks = await createTasksRepository(tx).openDueOn(due);
			if (tasks.length === 0) return [];
			const responsible = await responsibleFor(tx, tasks);
			const earlier = await remindersOf(
				tx,
				tasks.map(({ id }: DueTask) => id),
				due,
			);
			const reminded = new Set(
				earlier.map(({ recipientId, taskId }: Reminded) => `${taskId} ${recipientId}`),
			);
			return notifyAll(
				tx,
				tasks.map(({ id, name }: DueTask) => ({
					actorId: null,
					data: { due, name, taskId: id },
					dueAt,
					kind: 'task.due' as const,
					now,
					recipients: (responsible.get(id) ?? []).filter(
						(userId) => !reminded.has(`${id} ${userId}`),
					),
					subject: { id, type: 'task' },
				})),
			);
		});
	}
}

export { TaskReminders };
