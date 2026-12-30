/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables are mutable */
import { HttpClient, type HttpResourceRef } from '@angular/common/http';
import { inject, Injectable, type Signal } from '@angular/core';
import type {
	CreatedResponse,
	CreateTaskRequest,
	DuplicateTaskRequest,
	MoveTaskRequest,
	RichText,
	ProjectPeopleResponse,
	TaskDetail,
	UpdateTaskRequest,
} from '@wegweiser/shared';
import {
	API_PATHS,
	createdResponseSchema,
	projectPeopleResponseSchema,
	taskDetailSchema,
} from '@wegweiser/shared';
import type { Observable } from 'rxjs';

import { type ApiResult, REQUEST_FAILED, sendRequest } from '#/api/api-result';
import { ProjectsApi } from '#/projects/projects-api';

/**
 * Changes of tasks. A successful one loads the projects again; after a refusal the caller decides.
 * Changes do not wait for each other.
 */
@Injectable({ providedIn: 'root' })
export class TasksApi {
	private readonly http = inject(HttpClient);
	private readonly projects = inject(ProjectsApi);

	/**
	 * One task with its sub-tasks and history. Call it in an injection context.
	 *
	 * @param id - The id of the task, `null` for none.
	 * @returns The resource; it loads again when the id changes and after every change.
	 */
	public task(id: Signal<string | null>): HttpResourceRef<TaskDetail | undefined> {
		return this.projects.watch<TaskDetail>(
			() => {
				const taskId = id();
				return taskId === null ? undefined : `${API_PATHS.tasks}/${taskId}`;
			},
			(body) => taskDetailSchema.parse(body),
		);
	}

	/**
	 * The people who can be chosen on tasks of a project. Call it in an injection context.
	 *
	 * @param projectId - The project, `null` to ask nothing.
	 * @returns The resource.
	 */
	public people(
		projectId: Signal<string | null>,
	): HttpResourceRef<ProjectPeopleResponse | undefined> {
		return this.projects.watch<ProjectPeopleResponse>(
			() => {
				const id = projectId();
				return id === null ? undefined : `${API_PATHS.projects}/${id}/people`;
			},
			(body) => projectPeopleResponseSchema.parse(body),
		);
	}

	/**
	 * @param taskId - The task.
	 * @param changes - The fields that change; the others stay.
	 * @returns Success, or the code of the refusal.
	 */
	public async update(taskId: string, changes: Readonly<UpdateTaskRequest>): Promise<ApiResult> {
		return this.change(this.http.patch(`${API_PATHS.tasks}/${taskId}`, changes));
	}

	public async delete(taskId: string): Promise<ApiResult> {
		return this.change(this.http.delete(`${API_PATHS.tasks}/${taskId}`));
	}

	/**
	 * @param projectId - The project.
	 * @param input - The name, and the section or the parent task.
	 * @returns The id of the new task, or the code of the refusal.
	 */
	public async create(
		projectId: string,
		input: Readonly<CreateTaskRequest>,
	): Promise<ApiResult<CreatedResponse>> {
		return this.created(this.http.post(`${API_PATHS.projects}/${projectId}/tasks`, input));
	}

	/**
	 * @param taskId - The task or sub-task.
	 * @param sectionId - Where the copy of a task goes; `null` for a sub-task, which stays under its
	 *   parent.
	 * @returns The id of the copy, or the code of the refusal.
	 */
	public async duplicate(
		taskId: string,
		sectionId: string | null,
	): Promise<ApiResult<CreatedResponse>> {
		const body: DuplicateTaskRequest = sectionId === null ? {} : { sectionId };
		return this.created(this.http.post(`${API_PATHS.tasks}/${taskId}/duplicate`, body));
	}

	public async complete(taskId: string): Promise<ApiResult> {
		return this.change(this.http.post(`${API_PATHS.tasks}/${taskId}/complete`, null));
	}

	public async reopen(taskId: string): Promise<ApiResult> {
		return this.change(this.http.post(`${API_PATHS.tasks}/${taskId}/reopen`, null));
	}

	public async move(taskId: string, move: Readonly<MoveTaskRequest>): Promise<ApiResult> {
		return this.change(this.http.post(`${API_PATHS.tasks}/${taskId}/move`, move));
	}

	public async addComment(taskId: string, body: RichText): Promise<ApiResult> {
		return this.change(this.http.post(`${API_PATHS.tasks}/${taskId}/comments`, { body }));
	}

	public async updateComment(id: string, body: RichText): Promise<ApiResult> {
		return this.change(this.http.patch(`${API_PATHS.comments}/${id}`, { body }));
	}

	public async deleteComment(id: string): Promise<ApiResult> {
		return this.change(this.http.delete(`${API_PATHS.comments}/${id}`));
	}

	private async created(request: Observable<unknown>): Promise<ApiResult<CreatedResponse>> {
		const sent = await sendRequest(request);
		if (!sent.ok) return sent;
		// The task exists even when the answer is unreadable: show the real state.
		this.projects.reload();
		const parsed = createdResponseSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
	}

	private async change(request: Observable<unknown>): Promise<ApiResult> {
		const sent = await sendRequest(request);
		if (!sent.ok) return sent;
		this.projects.reload();
		return { ok: true, value: undefined };
	}
}
