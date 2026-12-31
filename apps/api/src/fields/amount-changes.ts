import { appendAudit } from '#/db/audit';
import type { Db } from '#/db/client';
import { type TaskAmount, createFieldsRepository } from '#/db/fields-repository';

// Amounts are costs: every change is an entry of the audit history, in the transaction of the change,
// and never an event of the task, which everyone in the project reads.

/** Who changes amounts, and where. */
interface Acting {
	readonly actorId: string;
	readonly projectId: string;
}

/** The amount of a field on a task, before and after a change. */
interface AmountChanged {
	readonly taskId: string;
	readonly fieldId: string;
	/** In cents, null for none. */
	readonly before: number | null;
	readonly after: number | null;
}

/**
 * @param tx - The transaction of the change.
 * @param acting - Who and where.
 * @param change - What changed.
 */
async function recordAmountChange(tx: Db, acting: Acting, change: AmountChanged): Promise<void> {
	const { after, before, fieldId, taskId } = change;
	await appendAudit(tx, {
		...acting,
		action: 'task.amount_changed',
		data: { after, before, field: fieldId },
		subject: { id: taskId, type: 'task' },
	});
}

/**
 * Records amounts that go with their field or their task.
 *
 * @param tx - The transaction that deletes them, before it does.
 * @param acting - Who and where.
 * @param amounts - The amounts.
 */
async function recordAmountsGone(
	tx: Db,
	acting: Acting,
	amounts: readonly TaskAmount[],
): Promise<void> {
	for (const { cents, fieldId, taskId } of amounts) {
		// oxlint-disable-next-line no-await-in-loop -- one transaction has one connection
		await recordAmountChange(tx, acting, { after: null, before: cents, fieldId, taskId });
	}
}

/**
 * Records every amount of tasks that are about to be deleted. The project must be locked.
 *
 * @param tx - The transaction that deletes them, before it does.
 * @param removal - What goes.
 * @param removal.actorId - Who deletes; they are not told of an amount.
 * @param removal.projectId - The project.
 * @param removal.taskIds - Every task that goes, sub-tasks too.
 */
async function recordAmountsRemoved(
	tx: Db,
	{ actorId, projectId, taskIds }: Acting & { readonly taskIds: readonly string[] },
): Promise<void> {
	const amounts = await createFieldsRepository(tx).amountsOfTasks(taskIds);
	await recordAmountsGone(tx, { actorId, projectId }, amounts);
}

export { recordAmountChange, recordAmountsGone, recordAmountsRemoved };
