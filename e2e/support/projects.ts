import {
	type APIRequestContext,
	type Browser,
	type BrowserContext,
	type Locator,
	type Page,
	expect,
} from '@playwright/test';
import {
	API_PATHS,
	createdResponseSchema,
	projectDetailSchema,
	type RichText,
	type Role,
	type UpdateTaskRequest,
	uploadTicketSchema,
} from '@wegweiser/shared';

import { newPersonContext } from '#support/fixtures';
import { acceptInvitation, invitePerson, setUpPasskey, writeHeaders } from '#support/people';
import { addVirtualAuthenticator } from '#support/virtual-authenticator';

const CREATED = 201;
const NO_CONTENT = 204;

/** A person the test invited and set up, signed in in a context of their own. */
interface Member {
	readonly context: BrowserContext;
	readonly page: Page;
}

/** What a member needs. */
interface Invite {
	readonly baseURL: string | undefined;
	readonly browser: Browser;
	readonly email: string;
	/** A name no other test uses: every project offers all board members as responsible. */
	readonly name: string;
	readonly request: APIRequestContext;
	readonly role: Role;
}

/** A project with one task in its first section. */
interface Seeded {
	readonly projectId: string;
	readonly sectionId: string;
	readonly taskId: string;
}

/**
 * Invites a person through the API, lets them accept and sets up a passkey.
 *
 * @param invite - Who to invite, and with what.
 * @returns Their context and page, on the overview.
 */
async function member(invite: Invite): Promise<Member> {
	const link = await invitePerson(invite.request, invite.baseURL, {
		email: invite.email,
		name: invite.name,
		roles: [invite.role],
	});
	const context = await newPersonContext(invite.browser);
	const page = await context.newPage();
	await addVirtualAuthenticator(page);
	await acceptInvitation(page, link);
	await setUpPasskey(page);
	return { context, page };
}

/**
 * Creates a task at the end of a section through the API, as the admin.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param task - Its name and where it goes.
 * @param task.name - The name.
 * @param task.projectId - The project.
 * @param task.sectionId - The section.
 * @returns The id of the task.
 */
async function seedTask(
	request: APIRequestContext,
	baseURL: string | undefined,
	task: { readonly name: string; readonly projectId: string; readonly sectionId: string },
): Promise<string> {
	const { name, projectId, sectionId } = task;
	const created = await request.post(`${API_PATHS.projects}/${projectId}/tasks`, {
		data: { name, sectionId },
		headers: writeHeaders(baseURL),
	});
	expect(created.status()).toBe(CREATED);
	return createdResponseSchema.parse(await created.json()).id;
}

/**
 * Creates a sub-task through the API, as the admin.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param subtask - Its name and where it goes.
 * @param subtask.name - The name.
 * @param subtask.parentId - The task it belongs to.
 * @param subtask.projectId - The project.
 * @returns The id of the sub-task.
 */
async function seedSubtask(
	request: APIRequestContext,
	baseURL: string | undefined,
	subtask: { readonly name: string; readonly parentId: string; readonly projectId: string },
): Promise<string> {
	const { name, parentId, projectId } = subtask;
	const created = await request.post(`${API_PATHS.projects}/${projectId}/tasks`, {
		data: { name, parentId },
		headers: writeHeaders(baseURL),
	});
	expect(created.status()).toBe(CREATED);
	return createdResponseSchema.parse(await created.json()).id;
}

/**
 * Comments on a task through the API, as the admin.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param comment - The task and what is said.
 * @param comment.taskId - The task.
 * @param comment.body - The formatted text.
 */
async function seedComment(
	request: APIRequestContext,
	baseURL: string | undefined,
	comment: { readonly taskId: string; readonly body: RichText },
): Promise<void> {
	const created = await request.post(`${API_PATHS.tasks}/${comment.taskId}/comments`, {
		data: { body: comment.body },
		headers: writeHeaders(baseURL),
	});
	expect(created.status()).toBe(CREATED);
}

/** A file for a task: invented content under an invented name. */
interface SeededFile {
	readonly name: string;
	readonly type: string;
	readonly bytes: Buffer;
}

/**
 * Attaches a file to a task through the API, as the admin: announced, sent and confirmed.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param attachment - The task and the file.
 * @param attachment.taskId - The task.
 * @param attachment.file - The file.
 * @returns The id of the attachment.
 */
async function seedAttachment(
	request: APIRequestContext,
	baseURL: string | undefined,
	attachment: { readonly taskId: string; readonly file: SeededFile },
): Promise<string> {
	const { bytes, name, type } = attachment.file;
	const announced = await request.post(`${API_PATHS.tasks}/${attachment.taskId}/attachments`, {
		data: { name, size: bytes.length, type },
		headers: writeHeaders(baseURL),
	});
	expect(announced.status()).toBe(CREATED);
	const { id, upload } = uploadTicketSchema.parse(await announced.json());
	const sent = await request.put(upload.url, {
		data: bytes,
		headers: { ...writeHeaders(baseURL), ...upload.headers },
	});
	expect(sent.status()).toBe(NO_CONTENT);
	const confirmed = await request.post(`${API_PATHS.attachments}/${id}/confirm`, {
		headers: writeHeaders(baseURL),
	});
	expect(confirmed.status()).toBe(NO_CONTENT);
	return id;
}

/**
 * Creates a project with one task through the API, as the admin.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param names - The names of both.
 * @param names.project - The name of the project.
 * @param names.task - The name of the task.
 * @returns The ids of the project, its first section and the task.
 */
async function seedProject(
	request: APIRequestContext,
	baseURL: string | undefined,
	names: { readonly project: string; readonly task: string },
): Promise<Seeded> {
	const created = await request.post(API_PATHS.projects, {
		data: { name: names.project },
		headers: writeHeaders(baseURL),
	});
	expect(created.status()).toBe(CREATED);
	const { id: projectId } = createdResponseSchema.parse(await created.json());
	const detail = await request.get(`${API_PATHS.projects}/${projectId}`);
	const [section] = projectDetailSchema.parse(await detail.json()).sections;
	if (section === undefined) throw new Error('The new project has no section');
	const sectionId = section.id;
	const taskId = await seedTask(request, baseURL, { name: names.task, projectId, sectionId });
	return { projectId, sectionId, taskId };
}

/**
 * Changes a task through the API, as the admin.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param change - The task and its new values.
 * @param change.taskId - The task.
 * @param change.values - The fields to change.
 */
async function changeTask(
	request: APIRequestContext,
	baseURL: string | undefined,
	change: { readonly taskId: string; readonly values: UpdateTaskRequest },
): Promise<void> {
	const changed = await request.patch(`${API_PATHS.tasks}/${change.taskId}`, {
		data: change.values,
		headers: writeHeaders(baseURL),
	});
	expect(changed.ok(), `changing the task: ${changed.status()}`).toBe(true);
}

/**
 * @param page - The page.
 * @param name - The heading.
 * @returns The section, the group of tasks or the task panel that is named by its heading.
 */
const region = (page: Page, name: string): Locator =>
	page.getByRole('region', { exact: true, name });

/**
 * @param page - A page with a project.
 * @param name - The name of a task that the person may move.
 * @returns Its row in the list or its card on the board.
 */
const taskItem = (page: Page, name: string): Locator =>
	page.locator('[data-task]').filter({ hasText: name });

/** Where a task is dropped. */
interface DropPoint {
	readonly target: Locator;
	/** The point in the target, from its top left corner; its center without one. */
	readonly position?: { readonly x: number; readonly y: number };
}

/**
 * Drags a task by its grip with the mouse, as a person does: the browser makes the drag events.
 *
 * @param page - A page with a project.
 * @param item - The row or card of the task.
 * @param drop - Where it is let go.
 */
async function dragTask(page: Page, item: Locator, drop: DropPoint): Promise<void> {
	const { position, target } = drop;
	const options = position === undefined ? {} : { position };
	await item.locator('[data-drag-grip]').hover();
	await page.mouse.down();
	// The first move starts the drag and enters the target, the second one is a move over it.
	await target.hover(options);
	await target.hover(options);
	await page.mouse.up();
}

export type { Seeded };
export {
	changeTask,
	dragTask,
	member,
	region,
	seedAttachment,
	seedComment,
	seedProject,
	seedSubtask,
	seedTask,
	taskItem,
};
