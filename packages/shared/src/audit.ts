// zod/mini with named imports, as in `#/api`.
import {
	array,
	discriminatedUnion,
	int,
	iso,
	literal,
	nullable,
	number,
	object,
	optional,
	regex,
	strictObject,
	string,
	uuid,
	type infer as Infer,
} from 'zod/mini';

import { rightsSnapshotSchema } from '#/projects';
import { roleSchema } from '#/roles';

/** Everything the audit history records. Later stages add their actions here. */
const AUDIT_ACTIONS = [
	'user.invited',
	'user.roles_changed',
	'user.access_reset',
	'user.deactivated',
	'user.reactivated',
	'user.anonymized',
	'project.created',
	'project.renamed',
	'project.rights_changed',
	'project.archived',
	'project.restored',
	'task.amount_changed',
] as const;
type AuditAction = (typeof AUDIT_ACTIONS)[number];

const noDataSchema = strictObject({});
/** An amount in cents; null for none. */
const centsSchema = nullable(number().check(int()));

/**
 * What an entry holds per action. Strict: an entry can never be changed, so nothing unplanned (a
 * name, an address) may slip in. People appear only as ids, in the actor and the subject.
 */
const AUDIT_DATA_SCHEMAS = {
	'project.archived': noDataSchema,
	'project.created': noDataSchema,
	'project.renamed': noDataSchema,
	'project.restored': noDataSchema,
	'project.rights_changed': strictObject({
		after: rightsSnapshotSchema,
		before: rightsSnapshotSchema,
	}),
	/** The subject is the task, `field` the id of its amount field. */
	'task.amount_changed': strictObject({
		after: centsSchema,
		before: centsSchema,
		field: uuid(),
	}),
	'user.access_reset': noDataSchema,
	'user.anonymized': noDataSchema,
	'user.deactivated': noDataSchema,
	'user.invited': strictObject({ roles: array(roleSchema) }),
	'user.reactivated': noDataSchema,
	'user.roles_changed': strictObject({ after: array(roleSchema), before: array(roleSchema) }),
} as const satisfies Record<AuditAction, unknown>;
type AuditData<A extends AuditAction> = Infer<(typeof AUDIT_DATA_SCHEMAS)[A]>;

/** The id of an entry: a Postgres `bigint` as text, short enough that it never overflows. */
const auditIdSchema = string().check(regex(/^\d{1,18}$/u));

const nameSchema = nullable(string());
const actorSchema = object({ id: uuid(), name: nameSchema });

/** The fields every entry has, whatever its action. A `name` is null for an anonymized person. */
const entryFields = {
	/** Null when the app itself acted: a job, or the first-admin command. */
	actor: nullable(actorSchema),
	correctsId: nullable(auditIdSchema),
	id: auditIdSchema,
	occurredAt: iso.datetime(),
	/** As an admin typed it, or a code of the app (`AUTO_ANONYMIZE_REASON`). */
	reason: nullable(string()),
	subject: object({ id: string(), name: nameSchema, type: string() }),
};

/** An entry of the history of people, the only one the app lists so far. */
const auditEntrySchema = discriminatedUnion('action', [
	object({
		...entryFields,
		action: literal('user.invited'),
		data: AUDIT_DATA_SCHEMAS['user.invited'],
	}),
	object({
		...entryFields,
		action: literal('user.roles_changed'),
		data: AUDIT_DATA_SCHEMAS['user.roles_changed'],
	}),
	object({
		...entryFields,
		action: literal('user.access_reset'),
		data: AUDIT_DATA_SCHEMAS['user.access_reset'],
	}),
	object({
		...entryFields,
		action: literal('user.deactivated'),
		data: AUDIT_DATA_SCHEMAS['user.deactivated'],
	}),
	object({
		...entryFields,
		action: literal('user.reactivated'),
		data: AUDIT_DATA_SCHEMAS['user.reactivated'],
	}),
	object({
		...entryFields,
		action: literal('user.anonymized'),
		data: AUDIT_DATA_SCHEMAS['user.anonymized'],
	}),
]);
type AuditEntry = Infer<typeof auditEntrySchema>;

/** The entries of one page of the history, newest first. */
const AUDIT_PAGE_SIZE = 50;

const auditListResponseSchema = object({
	entries: array(auditEntrySchema),
	/** The `before` of the next page, or null on the last one. */
	nextBefore: nullable(auditIdSchema),
});
type AuditListResponse = Infer<typeof auditListResponseSchema>;

const auditListQuerySchema = object({ before: optional(auditIdSchema) });
type AuditListQuery = Infer<typeof auditListQuerySchema>;

/**
 * The reason the retention job records when it anonymizes a person: a code, not a text, so the
 * history page shows it in the reader's language.
 */
const AUTO_ANONYMIZE_REASON = 'retention.deactivated_3_years';

export type { AuditAction, AuditData, AuditEntry, AuditListResponse, AuditListQuery };
export {
	AUDIT_ACTIONS,
	AUDIT_DATA_SCHEMAS,
	auditEntrySchema,
	AUDIT_PAGE_SIZE,
	auditListResponseSchema,
	auditListQuerySchema,
	AUTO_ANONYMIZE_REASON,
};
