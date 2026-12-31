import {
	AUDIT_DATA_SCHEMAS,
	type AuditAction,
	type AuditData,
	type AuditEntry,
	auditEntrySchema,
	type PersonRef,
} from '@wegweiser/shared';
import { and, asc, desc, eq, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import type { Db } from '#/db/client';
import { PERSON_COLUMNS, type PersonRow, personRef } from '#/db/projects-repository';
import { auditEntries, users } from '#/db/schema';

/** What an entry is about. */
export interface AuditSubject {
	readonly type: string;
	readonly id: string;
}

/** A new entry. */
export interface NewAuditEntry<A extends AuditAction> {
	/** Who acted, or `null` when the app itself did. */
	readonly actorId: string | null;
	readonly action: A;
	readonly subject: AuditSubject;
	readonly projectId?: string | null;
	readonly data: AuditData<A>;
	readonly reason?: string | null;
	/** The entry this one corrects. Needs a reason. */
	readonly correctsId?: string | null;
}

/**
 * Adds an entry to the audit history, the only way to write it. Called with the transaction of the
 * change, so that a change and its entry commit together or not at all.
 *
 * @param tx - The transaction of the change.
 * @param entry - The entry.
 * @returns The id of the entry.
 * @throws {Error} For data that does not match the action, and for a correction without a reason.
 */
export async function appendAudit<A extends AuditAction>(
	tx: Db,
	entry: NewAuditEntry<A>,
): Promise<string> {
	const { action, actorId, correctsId = null, projectId = null, reason = null, subject } = entry;
	const data = AUDIT_DATA_SCHEMAS[action].parse(entry.data);
	if (correctsId !== null && reason === null) throw new Error('A correction needs a reason');
	const [{ id }] = await tx
		.insert(auditEntries)
		.values({
			action,
			actorId,
			correctsId: correctsId === null ? null : BigInt(correctsId),
			data,
			projectId,
			reason,
			subjectId: subject.id,
			subjectType: subject.type,
		})
		.returning({ id: auditEntries.id });
	return String(id);
}

/**
 * Lists the history of all people, newest first, with the names the people have now; an anonymized
 * person has none.
 *
 * @param db - The database.
 * @param page - The page.
 * @param page.before - Only entries before this id.
 * @param page.limit - The most entries.
 * @returns The entries.
 */
export async function listPeopleAudit(
	db: Db,
	page: { readonly before?: string | undefined; readonly limit: number },
): Promise<AuditEntry[]> {
	const actor = alias(users, 'actor');
	const subject = alias(users, 'subject');
	const before = page.before === undefined ? null : BigInt(page.before);
	const rows = await db
		.select({
			actorGone: actor.anonymizedAt,
			actorName: actor.name,
			entry: auditEntries,
			subjectGone: subject.anonymizedAt,
			subjectName: subject.name,
		})
		.from(auditEntries)
		.leftJoin(actor, eq(actor.id, auditEntries.actorId))
		.leftJoin(subject, eq(sql`${subject.id}::text`, auditEntries.subjectId))
		.where(
			and(
				eq(auditEntries.subjectType, 'user'),
				before === null ? undefined : lt(auditEntries.id, before),
			),
		)
		.orderBy(desc(auditEntries.id))
		.limit(page.limit);
	const entries: AuditEntry[] = [];
	for (const { actorGone, actorName, entry, subjectGone, subjectName } of rows) {
		const correctsId = entry.correctsId === null ? null : String(entry.correctsId);
		const parsed = auditEntrySchema.parse({
			action: entry.action,
			actor:
				entry.actorId === null
					? null
					: { id: entry.actorId, name: actorGone === null ? actorName : null },
			correctsId,
			data: entry.data,
			id: String(entry.id),
			occurredAt: entry.occurredAt.toISOString(),
			reason: entry.reason,
			subject: {
				id: entry.subjectId,
				name: subjectGone === null ? subjectName : null,
				type: entry.subjectType,
			},
		});
		entries.push(parsed);
	}
	return entries;
}

/** A change of an amount of a task, as stored. */
export interface AmountChangeRecord extends Readonly<AuditData<'task.amount_changed'>> {
	readonly id: string;
	readonly at: Readonly<Date>;
	readonly actor: PersonRef;
}

/** An entry of `listAmountChanges` with its actor, as selected. */
interface AmountChangeRow extends PersonRow {
	readonly data: unknown;
	readonly entryId: bigint;
	readonly occurredAt: Readonly<Date>;
}

/**
 * Lists the changes of the amounts of a task, only for people with `amounts.read`.
 *
 * @param db - The database.
 * @param taskId - The task, its id as the database writes it.
 * @returns The changes, oldest first, with the people as they are now.
 */
export async function listAmountChanges(db: Db, taskId: string): Promise<AmountChangeRecord[]> {
	const rows = await db
		.select({
			...PERSON_COLUMNS,
			data: auditEntries.data,
			entryId: auditEntries.id,
			occurredAt: auditEntries.occurredAt,
		})
		.from(auditEntries)
		// Only people change amounts, so every entry has its actor.
		.innerJoin(users, eq(users.id, auditEntries.actorId))
		.where(
			and(
				eq(auditEntries.subjectType, 'task'),
				eq(auditEntries.subjectId, taskId),
				eq(auditEntries.action, 'task.amount_changed'),
			),
		)
		.orderBy(asc(auditEntries.id));
	return rows.map((row: AmountChangeRow) => {
		const { after, before, field } = AUDIT_DATA_SCHEMAS['task.amount_changed'].parse(row.data);
		const actor = personRef(row);
		return { actor, after, at: row.occurredAt, before, field, id: String(row.entryId) };
	});
}
