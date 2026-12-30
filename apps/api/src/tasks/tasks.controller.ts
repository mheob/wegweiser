import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Inject,
	Param,
	Patch,
	Post,
} from '@nestjs/common';
import {
	API_PATHS,
	type Assignee,
	type CreateTaskRequest,
	type CreatedResponse,
	type DuplicateTaskRequest,
	type IdParam,
	type MoveTaskRequest,
	type Priority,
	type RichText,
	type TaskDetail,
	createTaskSchema,
	duplicateTaskSchema,
	idParamSchema,
	moveTaskSchema,
	updateTaskSchema,
} from '@wegweiser/shared';

import { CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { TasksService } from '#/tasks/tasks.service';

// The global prefix `api` (configure-app.ts) adds the first segment of the shared paths.
const PROJECTS = API_PATHS.projects.replace(/^\/api\//u, '');
const TASKS = API_PATHS.tasks.replace(/^\/api\//u, '');

/** The changes of a task as their schema parses them, to read only. */
interface UpdateBody {
	readonly description?: Readonly<RichText> | null;
	readonly due?: string | null;
	readonly involved?: readonly string[];
	readonly name?: string;
	readonly priority?: Priority;
	readonly responsible?: readonly Readonly<Assignee>[];
}

/**
 * Tasks and sub-tasks. No route needs an app permission: the service checks the person's level in
 * the task's project (`ProjectAccess`).
 */
@Controller()
export class TasksController {
	public constructor(@Inject(TasksService) private readonly tasks: TasksService) {}

	@Post(`${PROJECTS}/:id/tasks`)
	public async create(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: createTaskSchema }) body: CreateTaskRequest,
	): Promise<CreatedResponse> {
		return { id: await this.tasks.create(principal, params.id, body) };
	}

	@Get(`${TASKS}/:id`)
	public async detail(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<TaskDetail> {
		return this.tasks.detail(principal, params.id);
	}

	@Patch(`${TASKS}/:id`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async update(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the document types are mutable arrays
		@Body({ schema: updateTaskSchema }) body: UpdateBody,
	): Promise<void> {
		await this.tasks.update(principal, params.id, body);
	}

	@Post(`${TASKS}/:id/complete`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async complete(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<void> {
		await this.tasks.complete(principal, params.id);
	}

	@Post(`${TASKS}/:id/reopen`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async reopen(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<void> {
		await this.tasks.reopen(principal, params.id);
	}

	@Post(`${TASKS}/:id/move`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async move(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: moveTaskSchema }) body: MoveTaskRequest,
	): Promise<void> {
		await this.tasks.move(principal, params.id, body);
	}

	@Post(`${TASKS}/:id/duplicate`)
	public async duplicate(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
		@Body({ schema: duplicateTaskSchema }) body: DuplicateTaskRequest,
	): Promise<CreatedResponse> {
		return { id: await this.tasks.duplicate(principal, params.id, body) };
	}

	@Delete(`${TASKS}/:id`)
	@HttpCode(HttpStatus.NO_CONTENT)
	public async delete(
		@CurrentPrincipal() principal: Principal,
		@Param({ schema: idParamSchema }) params: IdParam,
	): Promise<void> {
		await this.tasks.delete(principal, params.id);
	}
}
