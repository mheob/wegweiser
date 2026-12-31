import type { AuditAction } from '@wegweiser/shared';

/**
 * The fields of an entry's data that hold amounts, per action. Only people with `amounts.read` see
 * them: an answer that lists such an action to other people declares these fields optional.
 */
export const AUDIT_AMOUNT_FIELDS: Readonly<Record<AuditAction, readonly string[]>> = {
	'project.archived': [],
	'project.created': [],
	'project.renamed': [],
	'project.restored': [],
	'project.rights_changed': [],
	'task.amount_changed': ['before', 'after'],
	'user.access_reset': [],
	'user.anonymized': [],
	'user.deactivated': [],
	'user.invited': [],
	'user.reactivated': [],
	'user.roles_changed': [],
};

/**
 * Leaves out the amounts for a reader who may not see them.
 *
 * @param data - The data of an entry.
 * @param fields - The fields that hold amounts.
 * @param canReadAmounts - Whether the reader has `amounts.read`.
 * @returns The data the reader may see.
 */
export function redactAmounts(
	data: Readonly<Record<string, unknown>>,
	fields: readonly string[],
	canReadAmounts: boolean,
): Record<string, unknown> {
	const visible: Record<string, unknown> = { ...data };
	if (!canReadAmounts) for (const field of fields) Reflect.deleteProperty(visible, field);
	return visible;
}
