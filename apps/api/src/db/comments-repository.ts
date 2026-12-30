/* oxlint-disable typescript/prefer-readonly-parameter-types -- the document types are mutable arrays */
import type { PersonRef, RichText } from '@wegweiser/shared';
import { asc, count, eq, inArray } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { PERSON_COLUMNS, type PersonRow, personRef } from '#/db/projects-repository';
import { taskComments, users } from '#/db/schema';

/** Whose a comment is and on which task. */
interface CommentRecord {
	readonly taskId: string;
	readonly authorId: string;
}

/** A comment with its author, as stored. */
interface ListedComment {
	readonly id: string;
	readonly author: PersonRef;
	readonly body: RichText;
	readonly createdAt: Readonly<Date>;
	readonly editedAt: Readonly<Date> | null;
}

interface NewComment extends CommentRecord {
	readonly body: Readonly<RichText>;
}

/** The data access of comments. */
interface CommentsRepository {
	/** @returns The comment, or `null`. The id must be a UUID. */
	readonly findById: (commentId: string) => Promise<CommentRecord | null>;
	/** @returns The task's comments, oldest first. */
	readonly ofTask: (taskId: string) => Promise<ListedComment[]>;
	/** @returns How many comments each of these tasks has; a task without any is left out. */
	readonly countByTask: (taskIds: readonly string[]) => Promise<Map<string, number>>;
	/** @returns The new comment's id. */
	readonly create: (comment: NewComment) => Promise<string>;
	readonly update: (
		commentId: string,
		changes: { readonly body: Readonly<RichText>; readonly editedAt: Readonly<Date> },
	) => Promise<void>;
	readonly remove: (commentId: string) => Promise<void>;
}

/**
 * @param db - The database, or a transaction.
 * @param taskId - The task.
 * @returns Its comments, oldest first.
 */
async function listComments(db: Db, taskId: string): Promise<ListedComment[]> {
	const rows = await db
		.select({
			...PERSON_COLUMNS,
			body: taskComments.body,
			commentId: taskComments.id,
			createdAt: taskComments.createdAt,
			editedAt: taskComments.editedAt,
		})
		.from(taskComments)
		.innerJoin(users, eq(users.id, taskComments.authorId))
		.where(eq(taskComments.taskId, taskId))
		.orderBy(asc(taskComments.createdAt), asc(taskComments.id));
	return rows.map(
		(
			row: PersonRow & {
				readonly body: unknown;
				readonly commentId: string;
				readonly createdAt: Readonly<Date>;
				readonly editedAt: Readonly<Date> | null;
			},
		) => ({
			author: personRef(row),
			// The column holds only what the schema of the request accepted.
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
			body: row.body as RichText,
			createdAt: row.createdAt,
			editedAt: row.editedAt,
			id: row.commentId,
		}),
	);
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createCommentsRepository(db: Db): CommentsRepository {
	return {
		async countByTask(taskIds) {
			const rows = await db
				.select({ comments: count(), taskId: taskComments.taskId })
				.from(taskComments)
				.where(inArray(taskComments.taskId, [...taskIds]))
				.groupBy(taskComments.taskId);
			return new Map(
				rows.map((row: Readonly<{ comments: number; taskId: string }>) => [
					row.taskId,
					row.comments,
				]),
			);
		},

		async create(comment) {
			const [{ id }] = await db
				.insert(taskComments)
				.values(comment)
				.returning({ id: taskComments.id });
			return id;
		},

		async findById(commentId) {
			const rows = await db
				.select({ authorId: taskComments.authorId, taskId: taskComments.taskId })
				.from(taskComments)
				.where(eq(taskComments.id, commentId));
			return rows.at(0) ?? null;
		},

		async ofTask(taskId) {
			return listComments(db, taskId);
		},

		async remove(commentId) {
			await db.delete(taskComments).where(eq(taskComments.id, commentId));
		},

		async update(commentId, changes) {
			await db.update(taskComments).set(changes).where(eq(taskComments.id, commentId));
		},
	};
}

export type { CommentRecord, CommentsRepository, ListedComment };
export { createCommentsRepository };
