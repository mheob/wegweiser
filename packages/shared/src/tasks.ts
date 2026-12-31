// zod/mini with named imports, as in `#/api`.
import {
	array,
	boolean,
	discriminatedUnion,
	enum as zodEnum,
	extend,
	iso,
	literal,
	maxLength,
	minLength,
	nullable,
	object,
	optional,
	refine,
	strictObject,
	string,
	toLowerCase,
	trim,
	union,
	uuid,
	type infer as Infer,
} from 'zod/mini';

import { accessLevelSchema } from '#/access';
import { attachmentSchema } from '#/attachments';
import { commentSchema } from '#/comments';
import { amountChangeSchema, taskFieldSchema } from '#/fields';
import { personRefSchema } from '#/person-ref';
import { richTextSchema, richTextShapeSchema } from '#/rich-text';
import {
	chosenDateSchema,
	countSchema,
	positionSchema,
	somethingToChange,
	withoutNull,
} from '#/schema-parts';

const MAX_TASK_NAME_LENGTH = 200;

const PRIORITIES = ['none', 'low', 'medium', 'high'] as const;
type Priority = (typeof PRIORITIES)[number];

/** The roles a task can be given to. */
const ASSIGNEE_ROLES = ['board', 'property_management', 'house_staff'] as const;
type AssigneeRole = (typeof ASSIGNEE_ROLES)[number];

const prioritySchema = zodEnum(PRIORITIES);
const roleAssigneeSchema = object({ kind: literal('role'), role: zodEnum(ASSIGNEE_ROLES) });

/**
 * The id of a chosen person. Lowercased, so that the same person in another case counts as
 * repeated, here as in the database.
 */
const personIdSchema = uuid().check(toLowerCase());

const assigneeSchema = discriminatedUnion('kind', [
	object({ id: personIdSchema, kind: literal('person') }),
	roleAssigneeSchema,
]);
type Assignee = Infer<typeof assigneeSchema>;

const responsibleSchema = discriminatedUnion('kind', [
	object({ kind: literal('person'), person: personRefSchema }),
	roleAssigneeSchema,
]);

const dateSchema = iso.date();
const timestampSchema = iso.datetime();

const taskSummarySchema = object({
	attachmentCount: countSchema,
	commentCount: countSchema,
	completedAt: nullable(timestampSchema),
	due: nullable(dateSchema),
	id: uuid(),
	name: string(),
	/** Null for a task of a section. */
	parentId: nullable(uuid()),
	priority: prioritySchema,
	responsible: array(responsibleSchema),
	/** Null for a sub-task. */
	sectionId: nullable(uuid()),
	subtasks: object({ done: countSchema, total: countSchema }),
});
type TaskSummary = Infer<typeof taskSummarySchema>;

const TASK_EVENT_KINDS = [
	'created',
	'responsible',
	'due',
	'section',
	'completed',
	'reopened',
	'commentDeleted',
	'attachmentAdded',
	'attachmentRemoved',
	'field',
] as const;

/** The new due date of a `due` event, null when it was removed. */
const eventDueSchema = nullable(dateSchema);
/** The file of an `attachment…` event, null once it no longer exists. */
const eventFileSchema = nullable(string());
/** The field of a `field` event, null once it no longer exists, and always for an amount field. */
const eventFieldNameSchema = nullable(string());

const taskEventSchema = object({
	actor: personRefSchema,
	at: timestampSchema,
	/** Whose comment a `commentDeleted` event removed. */
	author: optional(personRefSchema),
	due: optional(eventDueSchema),
	fieldName: optional(eventFieldNameSchema),
	file: optional(eventFileSchema),
	id: string(),
	kind: zodEnum(TASK_EVENT_KINDS),
	/** The name of the new section of a `section` event. */
	section: optional(string()),
});
type TaskEvent = Infer<typeof taskEventSchema>;

const taskDetailSchema = extend(taskSummarySchema, {
	/** Oldest first. Always empty for people without `amounts.read`. */
	amountHistory: array(amountChangeSchema),
	archived: boolean(),
	/** Oldest first. */
	attachments: array(attachmentSchema),
	/** Whether files can be attached: false without a configured storage. */
	attachmentsEnabled: boolean(),
	children: array(taskSummarySchema),
	/** Oldest first. */
	comments: array(commentSchema),
	completedBy: nullable(personRefSchema),
	createdAt: timestampSchema,
	createdBy: personRefSchema,
	/** Without the write limits: what is stored is always readable. */
	description: nullable(richTextShapeSchema),
	/** Every field of the project in its order, without the amount fields for people who may not know. */
	fields: array(taskFieldSchema),
	history: array(taskEventSchema),
	involved: array(personRefSchema),
	level: accessLevelSchema,
	projectId: uuid(),
});
type TaskDetail = Infer<typeof taskDetailSchema>;

/** A task in "my tasks", which lists tasks of all projects. */
const myTaskSchema = extend(taskSummarySchema, {
	/** What the person may do in the task's project. */
	level: accessLevelSchema,
	/** The name of the parent of a sub-task, else null. */
	parentName: nullable(string()),
	projectId: uuid(),
	projectName: string(),
});
type MyTask = Infer<typeof myTaskSchema>;

const myTasksResponseSchema = object({ tasks: array(myTaskSchema) });
type MyTasksResponse = Infer<typeof myTasksResponseSchema>;

/** Which further tasks "my tasks" shows. Only `true` switches one on. */
const myTasksQuerySchema = object({
	done: optional(literal('true')),
	involved: optional(literal('true')),
});
type MyTasksQuery = Infer<typeof myTasksQuerySchema>;

const taskNameSchema = string().check(
	trim(),
	minLength(1),
	maxLength(MAX_TASK_NAME_LENGTH),
	withoutNull,
);

/** The id of a section or a task in a body. Lowercased, as the database writes ids. */
const bodyIdSchema = uuid().check(toLowerCase());

/** A task goes into a section, a sub-task under its parent: exactly one of the two. */
const createTaskSchema = union([
	strictObject({ name: taskNameSchema, sectionId: bodyIdSchema }),
	strictObject({ name: taskNameSchema, parentId: bodyIdSchema }),
]);
type CreateTaskRequest = Infer<typeof createTaskSchema>;

/** A task is copied into a section; the copy of a sub-task stays under its parent. */
const duplicateTaskSchema = strictObject({ sectionId: optional(bodyIdSchema) });
type DuplicateTaskRequest = Infer<typeof duplicateTaskSchema>;

function areDistinct(values: readonly string[]): boolean {
	return new Set(values).size === values.length;
}

const distinctAssignees = refine<Assignee[]>(
	(list: readonly Readonly<Assignee>[]) =>
		areDistinct(list.map((entry) => (entry.kind === 'person' ? entry.id : entry.role))),
	'responsible must not repeat',
);
const distinctIds = refine<string[]>(areDistinct, 'involved must not repeat');

const responsibleChangeSchema = array(assigneeSchema).check(distinctAssignees);
const involvedChangeSchema = array(personIdSchema).check(distinctIds);
/** Null removes the description. */
const descriptionSchema = nullable(richTextSchema);
/** Null removes the date. */
const dueChangeSchema = nullable(chosenDateSchema);

/** Only the fields sent change; at least one. */
const updateTaskSchema = object({
	description: optional(descriptionSchema),
	due: optional(dueChangeSchema),
	involved: optional(involvedChangeSchema),
	name: optional(taskNameSchema),
	priority: optional(prioritySchema),
	responsible: optional(responsibleChangeSchema),
}).check(somethingToChange);
type UpdateTaskRequest = Infer<typeof updateTaskSchema>;

const moveTaskSchema = object({ index: positionSchema, sectionId: optional(bodyIdSchema) });
type MoveTaskRequest = Infer<typeof moveTaskSchema>;

export type {
	Assignee,
	AssigneeRole,
	CreateTaskRequest,
	DuplicateTaskRequest,
	MoveTaskRequest,
	MyTask,
	MyTasksQuery,
	MyTasksResponse,
	Priority,
	TaskDetail,
	TaskEvent,
	TaskSummary,
	UpdateTaskRequest,
};
export {
	ASSIGNEE_ROLES,
	assigneeSchema,
	createTaskSchema,
	duplicateTaskSchema,
	moveTaskSchema,
	myTaskSchema,
	myTasksQuerySchema,
	myTasksResponseSchema,
	personIdSchema,
	PRIORITIES,
	TASK_EVENT_KINDS,
	taskDetailSchema,
	taskEventSchema,
	taskSummarySchema,
	updateTaskSchema,
};
