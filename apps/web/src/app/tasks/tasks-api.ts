/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables are mutable */
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CreatedResponse, CreateTaskRequest, MoveTaskRequest } from '@wegweiser/shared';
import { API_PATHS, createdResponseSchema } from '@wegweiser/shared';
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
	 * @param projectId - The project.
	 * @param input - The name, and the section or the parent task.
	 * @returns The id of the new task, or the code of the refusal.
	 */
	public async create(
		projectId: string,
		input: Readonly<CreateTaskRequest>,
	): Promise<ApiResult<CreatedResponse>> {
		const sent = await sendRequest(
			this.http.post(`${API_PATHS.projects}/${projectId}/tasks`, input),
		);
		if (!sent.ok) return sent;
		// The task exists even when the answer is unreadable: show the real state.
		this.projects.reload();
		const parsed = createdResponseSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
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

	private async change(request: Observable<unknown>): Promise<ApiResult> {
		const sent = await sendRequest(request);
		if (!sent.ok) return sent;
		this.projects.reload();
		return { ok: true, value: undefined };
	}
}
