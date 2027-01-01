// zod/mini with named imports, as in `#/api`.
import {
	array,
	boolean,
	extend,
	gte,
	int,
	iso,
	maxLength,
	minLength,
	nullable,
	number,
	object,
	optional,
	partialRecord,
	refine,
	strictObject,
	string,
	toLowerCase,
	trim,
	uuid,
	type infer as Infer,
} from 'zod/mini';

import { type AccessLevel, accessLevelSchema } from '#/access';
import { listFieldSchema, listValueSchema } from '#/fields';
import { personRefSchema } from '#/person-ref';
import { type Role, roleSchema } from '#/roles';
import { positionSchema, somethingToChange, withoutNull } from '#/schema-parts';
import { personIdSchema, taskSummarySchema } from '#/tasks';

const MAX_PROJECT_NAME_LENGTH = 100;

/** The name of a project or a section. */
const nameSchema = string().check(
	trim(),
	minLength(1),
	maxLength(MAX_PROJECT_NAME_LENGTH),
	withoutNull,
);

const openTasksSchema = number().check(int(), gte(0));

const projectSummarySchema = object({
	archived: boolean(),
	id: uuid(),
	level: accessLevelSchema,
	name: string(),
	openTasks: openTasksSchema,
});
type ProjectSummary = Infer<typeof projectSummarySchema>;

const projectListResponseSchema = object({ projects: array(projectSummarySchema) });
type ProjectListResponse = Infer<typeof projectListResponseSchema>;

/**
 * The id in the path of a project, section or task route. Lowercased, as the database writes ids:
 * the history keeps the id of its subject as text.
 */
const idParamSchema = object({ id: uuid().check(toLowerCase()) });
type IdParam = Infer<typeof idParamSchema>;

/** The id of what a request created. */
const createdResponseSchema = object({ id: uuid() });
type CreatedResponse = Infer<typeof createdResponseSchema>;

const sectionSchema = object({ id: uuid(), name: string() });
type Section = Infer<typeof sectionSchema>;

const listedValuesSchema = array(listValueSchema);

/** What a sub-task of a listed task has in the fields of the project. */
const subtaskValuesSchema = object({
	completedAt: nullable(iso.datetime()),
	id: uuid(),
	name: string(),
	values: listedValuesSchema,
});
type SubtaskValues = Infer<typeof subtaskValuesSchema>;

const listedTaskSchema = extend(taskSummarySchema, {
	/** Only the sub-tasks with a value, in their order. */
	subtaskValues: array(subtaskValuesSchema),
	/** Its own values, in the order of the fields. */
	values: listedValuesSchema,
});
/** A task in the list and on the board of its project. */
type ListedTask = Infer<typeof listedTaskSchema>;

const projectDetailSchema = object({
	archived: boolean(),
	/** In their order; without `amounts.read` nothing tells of an amount field. */
	fields: array(listFieldSchema),
	id: uuid(),
	level: accessLevelSchema,
	name: string(),
	sections: array(sectionSchema),
	tasks: array(listedTaskSchema),
});
type ProjectDetail = Infer<typeof projectDetailSchema>;

/** Null means no access. */
const roleLevelSchema = nullable(accessLevelSchema);
/** The level per role; a role left out has no entry. */
const roleLevelsSchema = partialRecord(roleSchema, roleLevelSchema);

const personExceptionSchema = object({ level: accessLevelSchema, person: personRefSchema });

const rightsResponseSchema = object({
	people: array(personExceptionSchema),
	roles: roleLevelsSchema,
});
type RightsResponse = Infer<typeof rightsResponseSchema>;

const personLevelSchema = strictObject({ id: personIdSchema, level: accessLevelSchema });
const personLevelsSchema = array(personLevelSchema);

/** The rights of a project as the audit history keeps them: people only as ids. */
const rightsSnapshotSchema = strictObject({
	people: personLevelsSchema,
	roles: roleLevelsSchema,
});

const adminKeepsManage = refine<Partial<Record<Role, AccessLevel | null>>>(
	(roles: Readonly<Partial<Record<Role, AccessLevel | null>>>) =>
		roles.admin === undefined || roles.admin === 'manage',
	'the admin level is always manage',
);

const distinctPeople = refine<{ id: string }[]>(
	(people: readonly Readonly<{ id: string }>[]) =>
		new Set(people.map(({ id }) => id)).size === people.length,
	'people must not repeat',
);

const roleChangesSchema = roleLevelsSchema.check(adminKeepsManage);
const peopleChangesSchema = personLevelsSchema.check(distinctPeople);

const setRightsSchema = object({
	people: peopleChangesSchema,
	roles: roleChangesSchema,
});
type SetRightsRequest = Infer<typeof setRightsSchema>;

const projectPeopleResponseSchema = object({ people: array(personRefSchema) });
type ProjectPeopleResponse = Infer<typeof projectPeopleResponseSchema>;

const deletedTaskSchema = object({
	actor: personRefSchema,
	at: iso.datetime(),
	id: string(),
	taskName: string(),
});

/** The deleted tasks of a project. */
const projectHistoryResponseSchema = object({ entries: array(deletedTaskSchema) });
type ProjectHistoryResponse = Infer<typeof projectHistoryResponseSchema>;

const createProjectSchema = object({ name: nameSchema });
type CreateProjectRequest = Infer<typeof createProjectSchema>;

const renameProjectSchema = object({ name: nameSchema });
type RenameProjectRequest = Infer<typeof renameProjectSchema>;

const createSectionSchema = object({ name: nameSchema });
type CreateSectionRequest = Infer<typeof createSectionSchema>;

/** Only the fields sent change; at least one. */
const updateSectionSchema = object({
	index: optional(positionSchema),
	name: optional(nameSchema),
}).check(somethingToChange);
type UpdateSectionRequest = Infer<typeof updateSectionSchema>;

const moveToSchema = nullable(uuid().check(toLowerCase()));

/** Where the tasks of a deleted section go; null for a section without tasks. */
const deleteSectionSchema = object({ moveTo: moveToSchema });
type DeleteSectionRequest = Infer<typeof deleteSectionSchema>;

export type {
	CreatedResponse,
	CreateProjectRequest,
	CreateSectionRequest,
	DeleteSectionRequest,
	IdParam,
	ListedTask,
	ProjectDetail,
	ProjectHistoryResponse,
	ProjectListResponse,
	ProjectPeopleResponse,
	ProjectSummary,
	RenameProjectRequest,
	RightsResponse,
	Section,
	SetRightsRequest,
	SubtaskValues,
	UpdateSectionRequest,
};
export {
	createdResponseSchema,
	createProjectSchema,
	createSectionSchema,
	deleteSectionSchema,
	idParamSchema,
	projectDetailSchema,
	projectHistoryResponseSchema,
	projectListResponseSchema,
	projectPeopleResponseSchema,
	projectSummarySchema,
	renameProjectSchema,
	rightsResponseSchema,
	rightsSnapshotSchema,
	sectionSchema,
	setRightsSchema,
	subtaskValuesSchema,
	updateSectionSchema,
};
