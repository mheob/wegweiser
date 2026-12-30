/* oxlint-disable typescript/prefer-readonly-parameter-types -- the document types are mutable arrays */
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type AccessLevel, hasLevel, type RichText, sameRichText } from '@wegweiser/shared';

import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { CLOCK, type Clock } from '#/common/clock';
import { DB, type Db } from '#/db/client';
import { type CommentRecord, createCommentsRepository } from '#/db/comments-repository';
import { createProjectsRepository } from '#/db/projects-repository';
import { createTasksRepository, type TaskRecord } from '#/db/tasks-repository';
import { NotificationDispatcher } from '#/notifications/notification-dispatcher';
import { ProjectAccess } from '#/projects/project-access';
import { notifyCommented } from '#/tasks/task-notifications';

/**
 * @returns The answer for what does not exist, and for what the person must not learn of.
 */
function notFound(): ApiCodeException {
	return new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
}

/**
 * @returns The answer for another person's comment.
 */
function forbidden(): ApiCodeException {
	return new ApiCodeException(HttpStatus.FORBIDDEN, 'forbidden');
}

/** A comment that is about to change, with what decides whether it may. */
interface Found {
	readonly comment: CommentRecord;
	readonly task: TaskRecord;
	readonly level: AccessLevel;
}

/**
 * The comments on tasks. Writing needs the level `comment`; a person changes only their own, and
 * `manage` may delete any. Every change locks the project row first, as changes of tasks do.
 */
@Injectable()
export class CommentsService {
	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(ProjectAccess) private readonly access: ProjectAccess,
		@Inject(NotificationDispatcher) private readonly dispatcher: NotificationDispatcher,
	) {}

	/**
	 * Stores a comment. The people the task concerns hear about it.
	 *
	 * @param principal - Someone with `comment`.
	 * @param taskId - The task or sub-task.
	 * @param body - What the comment says.
	 * @returns The new comment's id.
	 */
	// oxlint-disable-next-line max-params -- who, where and what
	public async create(principal: Principal, taskId: string, body: RichText): Promise<string> {
		const { commentId, ids } = await this.db.transaction(async (tx) => {
			const { task } = await this.lockedTask(tx, principal, taskId);
			const created = await createCommentsRepository(tx).create({
				authorId: principal.userId,
				body,
				taskId: task.id,
			});
			const commenting = { actorId: principal.userId, now: this.clock.now(), task };
			return { commentId: created, ids: await notifyCommented(tx, commenting) };
		});
		await this.dispatcher.sendNow(ids);
		return commentId;
	}

	/**
	 * Changes a comment and marks it as edited. The same text again changes nothing.
	 *
	 * @param principal - The author, still with `comment`.
	 * @param commentId - The comment.
	 * @param body - What it says now.
	 * @throws {ApiCodeException} 403 `forbidden` for another person's comment.
	 */
	// oxlint-disable-next-line max-params -- who, which and what
	public async update(principal: Principal, commentId: string, body: RichText): Promise<void> {
		await this.db.transaction(async (tx) => {
			const { comment } = await this.lockedComment(tx, principal, commentId);
			if (comment.authorId !== principal.userId) throw forbidden();
			if (sameRichText(comment.body, body)) return;
			await createCommentsRepository(tx).update(commentId, { body, editedAt: this.clock.now() });
		});
	}

	/**
	 * Deletes a comment. The task's history records who deleted whose, without the text.
	 *
	 * @param principal - The author with `comment`, or someone with `manage`.
	 * @param commentId - The comment.
	 * @throws {ApiCodeException} 403 `forbidden` for another person's comment below `manage`.
	 */
	public async delete(principal: Principal, commentId: string): Promise<void> {
		await this.db.transaction(async (tx) => {
			const { comment, level, task } = await this.lockedComment(tx, principal, commentId);
			if (comment.authorId !== principal.userId && !hasLevel(level, 'manage')) throw forbidden();
			await createCommentsRepository(tx).remove(commentId);
			await createTasksRepository(tx).recordEvent({
				actorId: principal.userId,
				data: { author: comment.authorId },
				kind: 'commentDeleted',
				projectId: task.projectId,
				taskId: task.id,
			});
		});
	}

	/**
	 * @param tx - The transaction of the change.
	 * @param principal - The signed-in person.
	 * @param taskId - The task.
	 * @returns The task and the person's level, with the project locked and writable.
	 * @throws {ApiCodeException} As `ProjectAccess.require`, and 404 for an unknown task.
	 */
	private async lockedTask(
		tx: Db,
		principal: Principal,
		taskId: string,
	): Promise<{ task: TaskRecord; level: AccessLevel }> {
		const repository = createTasksRepository(tx);
		const found = await repository.findById(taskId);
		if (found === null) throw notFound();
		await createProjectsRepository(tx).lock(found.projectId);
		const options = { tx, write: true };
		const { level } = await this.access.require(principal, found.projectId, 'comment', options);
		// Read after the lock: another change may have deleted the task meanwhile.
		const task = await repository.findById(taskId);
		if (task === null) throw notFound();
		return { level, task };
	}

	/**
	 * @param tx - The transaction of the change.
	 * @param principal - The signed-in person.
	 * @param commentId - The comment.
	 * @returns The comment with its task and the person's level, the project locked and writable.
	 * @throws {ApiCodeException} As `lockedTask`, and 404 for an unknown comment.
	 */
	private async lockedComment(tx: Db, principal: Principal, commentId: string): Promise<Found> {
		const repository = createCommentsRepository(tx);
		const found = await repository.findById(commentId);
		if (found === null) throw notFound();
		const { level, task } = await this.lockedTask(tx, principal, found.taskId);
		// Read after the lock: another change may have deleted the comment meanwhile.
		const comment = await repository.findById(commentId);
		if (comment === null) throw notFound();
		return { comment, level, task };
	}
}
