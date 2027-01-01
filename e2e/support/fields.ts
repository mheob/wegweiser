import { type APIRequestContext, type APIResponse, expect } from '@playwright/test';
import {
	type AccessLevel,
	API_PATHS,
	type CreateFieldRequest,
	createdResponseSchema,
	DEFAULT_PROJECT_LEVELS,
	type FieldType,
	meResponseSchema,
	type SetFieldValueRequest,
} from '@wegweiser/shared';

import { writeHeaders } from '#support/people';
import { seedProject } from '#support/projects';
import { seedProvider } from '#support/providers';

const CREATED = 201;
const NO_CONTENT = 204;

/** A value for a field of a task. */
interface FieldValue {
	readonly fieldId: string;
	readonly taskId: string;
	readonly request: Readonly<SetFieldValueRequest>;
}

/**
 * Adds a field to a project through the API, as the admin.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param projectId - The project.
 * @param field - The name and the type of the field, which goes last.
 * @returns Its id.
 */
// oxlint-disable-next-line eslint/max-params -- the fixtures, the project and the field
async function seedField(
	request: APIRequestContext,
	baseURL: string | undefined,
	projectId: string,
	field: Readonly<CreateFieldRequest>,
): Promise<string> {
	const created = await request.post(`${API_PATHS.projects}/${projectId}/fields`, {
		data: field,
		headers: writeHeaders(baseURL),
	});
	expect(created.status()).toBe(CREATED);
	return createdResponseSchema.parse(await created.json()).id;
}

/**
 * Adds an option to a choice field through the API, as the admin.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param option - The field and the name of the option, which goes last.
 * @param option.fieldId - The field.
 * @param option.name - The name.
 * @returns Its id.
 */
async function seedOption(
	request: APIRequestContext,
	baseURL: string | undefined,
	option: { readonly fieldId: string; readonly name: string },
): Promise<string> {
	const created = await request.post(`${API_PATHS.fields}/${option.fieldId}/options`, {
		data: { name: option.name },
		headers: writeHeaders(baseURL),
	});
	expect(created.status()).toBe(CREATED);
	return createdResponseSchema.parse(await created.json()).id;
}

/**
 * Sends a value of a field, whatever the answer is.
 *
 * @param request - The API client of a person.
 * @param baseURL - The `baseURL` fixture.
 * @param value - The task, the field and the value.
 * @returns The answer.
 */
async function sendValue(
	request: APIRequestContext,
	baseURL: string | undefined,
	value: FieldValue,
): Promise<APIResponse> {
	return request.put(`${API_PATHS.tasks}/${value.taskId}/fields/${value.fieldId}`, {
		data: value.request,
		headers: writeHeaders(baseURL),
	});
}

/**
 * Fills in a field of a task through the API.
 *
 * @param request - The API client of someone who may.
 * @param baseURL - The `baseURL` fixture.
 * @param value - The task, the field and the value.
 */
async function seedValue(
	request: APIRequestContext,
	baseURL: string | undefined,
	value: FieldValue,
): Promise<void> {
	const saved = await sendValue(request, baseURL, value);
	expect(saved.status()).toBe(NO_CONTENT);
}

type FieldIds = Readonly<Record<FieldType, string>>;

/** A project with a field of every type and a task that has a value in each. */
interface Filled {
	readonly fields: FieldIds;
	readonly projectId: string;
	readonly providerId: string;
	readonly sectionId: string;
	readonly taskId: string;
}

/**
 * Adds a field of every type to a project through the API, as the admin.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param projectId - The project.
 * @returns The ids of the fields.
 */
async function seedEveryType(
	request: APIRequestContext,
	baseURL: string | undefined,
	projectId: string,
): Promise<FieldIds> {
	const field = async (name: string, type: FieldType): Promise<string> =>
		seedField(request, baseURL, projectId, { name, type });
	const text = await field('Angebotsnummer', 'text');
	const number = await field('Fläche in m²', 'number');
	const amount = await field('Kosten', 'amount');
	const date = await field('Abnahme', 'date');
	const choice = await field('Stand', 'choice');
	const person = await field('Ansprechperson', 'person');
	const provider = await field('Firma', 'provider');
	return { amount, choice, date, number, person, provider, text };
}

/**
 * @param request - The API client of a person.
 * @returns The id of the person.
 */
async function ownId(request: APIRequestContext): Promise<string> {
	const me = await request.get(API_PATHS.me);
	return meResponseSchema.parse(await me.json()).id;
}

/**
 * @param chosen - What the fields with a list are set to, by id.
 * @param chosen.optionId - The option.
 * @param chosen.personId - The person.
 * @param chosen.providerId - The company.
 * @returns A value of every type.
 */
function valuesOf(chosen: {
	readonly optionId: string;
	readonly personId: string;
	readonly providerId: string;
}): SetFieldValueRequest[] {
	return [
		{ type: 'text', value: 'A-2027-14' },
		{ type: 'number', value: '1234.5' },
		{ type: 'amount', value: 471_147 },
		{ type: 'date', value: '2027-03-15' },
		{ type: 'choice', value: chosen.optionId },
		{ type: 'person', value: chosen.personId },
		{ type: 'provider', value: chosen.providerId },
	];
}

/**
 * Creates a project with a field of every type and fills them in on its task through the API, as the
 * admin, who is the person in the person field.
 *
 * @param request - The API client of the admin, who is on the Beirat too.
 * @param baseURL - The `baseURL` fixture.
 * @param filling - What it is called.
 * @param filling.company - The company in the provider field, which is added to the list.
 * @param filling.names - The names of the project and the task.
 * @returns The ids.
 */
async function seedFilled(
	request: APIRequestContext,
	baseURL: string | undefined,
	filling: {
		readonly company: string;
		readonly names: { readonly project: string; readonly task: string };
	},
): Promise<Filled> {
	const { company, names } = filling;
	const seeded = await seedProject(request, baseURL, names);
	const fields = await seedEveryType(request, baseURL, seeded.projectId);
	const reach = { email: 'info@example.org', phone: '+49 800 5550177' };
	const providerId = await seedProvider(request, baseURL, { company, ...reach });
	const option = { fieldId: fields.choice, name: 'Beauftragt' };
	const optionId = await seedOption(request, baseURL, option);
	for (const value of valuesOf({ optionId, personId: await ownId(request), providerId })) {
		// oxlint-disable-next-line eslint/no-await-in-loop -- one after the other
		await seedValue(request, baseURL, {
			fieldId: fields[value.type],
			request: value,
			taskId: seeded.taskId,
		});
	}
	return { ...seeded, fields, providerId };
}

/**
 * Lets one person into a new project through the API, as the admin. Not their whole role: the house
 * staff of other tests must see no project. The roles keep the levels a project starts with.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param grant - Who gets which level where.
 * @param grant.level - The level.
 * @param grant.person - The API client of the person.
 * @param grant.projectId - The project.
 */
async function letIn(
	request: APIRequestContext,
	baseURL: string | undefined,
	grant: {
		readonly level: AccessLevel;
		readonly person: APIRequestContext;
		readonly projectId: string;
	},
): Promise<void> {
	const people = [{ id: await ownId(grant.person), level: grant.level }];
	const saved = await request.put(`${API_PATHS.projects}/${grant.projectId}/rights`, {
		data: { people, roles: DEFAULT_PROJECT_LEVELS },
		headers: writeHeaders(baseURL),
	});
	expect(saved.ok(), `setting the rights: ${saved.status()}`).toBe(true);
}

export type { Filled };
export { letIn, seedField, seedFilled, seedOption, seedValue, sendValue };
