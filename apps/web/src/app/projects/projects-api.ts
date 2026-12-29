/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables are mutable */
import { HttpClient, httpResource, type HttpResourceRef } from '@angular/common/http';
import { DestroyRef, inject, Injectable, type Signal } from '@angular/core';
import type {
	CreatedResponse,
	CreateProjectRequest,
	CreateSectionRequest,
	DeleteSectionRequest,
	ProjectDetail,
	ProjectListResponse,
	RenameProjectRequest,
	SetRightsRequest,
	UpdateSectionRequest,
} from '@wegweiser/shared';
import {
	API_PATHS,
	createdResponseSchema,
	projectDetailSchema,
	projectListResponseSchema,
} from '@wegweiser/shared';
import type { Observable } from 'rxjs';

import { type ApiResult, REQUEST_FAILED, sendRequest } from '#/api/api-result';

/**
 * Projects, their sections and their rights. Every answer is checked against its schema. A successful
 * change loads the list and every open project again.
 */
@Injectable({ providedIn: 'root' })
export class ProjectsApi {
	private readonly http = inject(HttpClient);
	/** The project resources whose owner still lives. */
	private readonly open = new Set<HttpResourceRef<ProjectDetail | undefined>>();

	public readonly projects = httpResource<ProjectListResponse>(() => API_PATHS.projects, {
		parse: (body) => projectListResponseSchema.parse(body),
	});

	/**
	 * One project with its sections and tasks. Call it in an injection context, such as a field of a
	 * component: the resource lives as long as that context does.
	 *
	 * @param id - The id of the project.
	 * @returns The resource; it loads again when the id changes and after every change.
	 */
	public project(id: Signal<string>): HttpResourceRef<ProjectDetail | undefined> {
		const resource = httpResource<ProjectDetail>(() => `${API_PATHS.projects}/${id()}`, {
			parse: (body) => projectDetailSchema.parse(body),
		});
		this.open.add(resource);
		inject(DestroyRef).onDestroy(() => {
			this.open.delete(resource);
		});
		return resource;
	}

	/** Loads the list and every open project again, after a change elsewhere or a stale answer. */
	public reload(): void {
		this.projects.reload();
		for (const project of this.open) project.reload();
	}

	public async create(input: Readonly<CreateProjectRequest>): Promise<ApiResult<CreatedResponse>> {
		return this.created(this.http.post(API_PATHS.projects, input));
	}

	public async rename(id: string, name: string): Promise<ApiResult> {
		const body: RenameProjectRequest = { name };
		return this.change(this.http.patch(`${API_PATHS.projects}/${id}`, body));
	}

	public async archive(id: string): Promise<ApiResult> {
		return this.change(this.http.post(`${API_PATHS.projects}/${id}/archive`, null));
	}

	public async restore(id: string): Promise<ApiResult> {
		return this.change(this.http.post(`${API_PATHS.projects}/${id}/restore`, null));
	}

	/**
	 * Replaces all rights of a project: a role or person left out loses the access.
	 *
	 * @param id - The id of the project.
	 * @param rights - Every level per role and every exception per person.
	 * @returns Success, or the code of the refusal.
	 */
	public async setRights(id: string, rights: Readonly<SetRightsRequest>): Promise<ApiResult> {
		return this.change(this.http.put(`${API_PATHS.projects}/${id}/rights`, rights));
	}

	public async createSection(projectId: string, name: string): Promise<ApiResult<CreatedResponse>> {
		const body: CreateSectionRequest = { name };
		return this.created(this.http.post(`${API_PATHS.projects}/${projectId}/sections`, body));
	}

	public async updateSection(
		sectionId: string,
		changes: Readonly<UpdateSectionRequest>,
	): Promise<ApiResult> {
		return this.change(this.http.patch(`${API_PATHS.sections}/${sectionId}`, changes));
	}

	/**
	 * @param sectionId - The section to delete.
	 * @param moveTo - Where its tasks go; `null` for a section without tasks.
	 * @returns Success, or the code of the refusal.
	 */
	public async deleteSection(sectionId: string, moveTo: string | null): Promise<ApiResult> {
		const body: DeleteSectionRequest = { moveTo };
		return this.change(this.http.post(`${API_PATHS.sections}/${sectionId}/delete`, body));
	}

	/**
	 * A change without an answer body (204).
	 *
	 * @param request - The request.
	 * @returns Success, or the code of the refusal.
	 */
	private async change(request: Observable<unknown>): Promise<ApiResult> {
		const sent = await sendRequest(request);
		if (!sent.ok) return sent;
		this.reload();
		return { ok: true, value: undefined };
	}

	/**
	 * A change that answers with the id of what it created.
	 *
	 * @param request - The request.
	 * @returns The id, or the code of the refusal.
	 */
	private async created(request: Observable<unknown>): Promise<ApiResult<CreatedResponse>> {
		const sent = await sendRequest(request);
		if (!sent.ok) return sent;
		// The change took place even when the answer is unreadable: show the real state.
		this.reload();
		const parsed = createdResponseSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
	}
}
