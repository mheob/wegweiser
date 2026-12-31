/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables are mutable */
import { HttpClient, type HttpResourceRef } from '@angular/common/http';
import { inject, Injectable, type Signal } from '@angular/core';
import {
	API_PATHS,
	type CreateFieldRequest,
	type CreateOptionRequest,
	type DeleteUsedRequest,
	type ProjectField,
	type ProjectFieldsResponse,
	projectFieldsResponseSchema,
	type ProviderNamesResponse,
	providerNamesResponseSchema,
	type SetFieldValueRequest,
	type UpdateFieldRequest,
} from '@wegweiser/shared';
import type { Observable } from 'rxjs';

import { type ApiResult, REQUEST_FAILED, sendRequest } from '#/api/api-result';
import { ProjectsApi } from '#/projects/projects-api';

/**
 * The fields of projects, their options and their values on tasks. A successful change loads the
 * projects and tasks again, as an open task shows the fields; after a refusal the caller decides.
 */
@Injectable({ providedIn: 'root' })
export class FieldsApi {
	private readonly http = inject(HttpClient);
	private readonly projects = inject(ProjectsApi);

	/**
	 * Call it in an injection context.
	 *
	 * @param projectId - The id of a project the person may manage.
	 * @returns Its fields in their order; loads again as `ProjectsApi.project` does.
	 */
	public fields(projectId: Signal<string>): HttpResourceRef<ProjectFieldsResponse | undefined> {
		return this.projects.watch<ProjectFieldsResponse>(
			() => `${API_PATHS.projects}/${projectId()}/fields`,
			(body) => projectFieldsResponseSchema.parse(body),
		);
	}

	/**
	 * The companies a provider field can be set to, by name only. Call it in an injection context.
	 *
	 * @param projectId - A project in which the person may write, `null` to ask nothing.
	 * @returns The resource; loads again as `ProjectsApi.project` does.
	 */
	public providerNames(
		projectId: Signal<string | null>,
	): HttpResourceRef<ProviderNamesResponse | undefined> {
		return this.projects.watch<ProviderNamesResponse>(
			() => {
				const id = projectId();
				return id === null ? undefined : `${API_PATHS.projects}/${id}/provider-names`;
			},
			(body) => providerNamesResponseSchema.parse(body),
		);
	}

	/**
	 * Reads the fields beside the resource, for a dialog that must know the number as it is now.
	 *
	 * @param projectId - The id of a project the person may manage.
	 * @returns Its fields, or the code of the refusal.
	 */
	public async latest(projectId: string): Promise<ApiResult<readonly ProjectField[]>> {
		const sent = await sendRequest(this.http.get(`${API_PATHS.projects}/${projectId}/fields`));
		if (!sent.ok) return sent;
		const parsed = projectFieldsResponseSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data.fields } : REQUEST_FAILED;
	}

	public async create(projectId: string, field: Readonly<CreateFieldRequest>): Promise<ApiResult> {
		return this.change(this.http.post(`${API_PATHS.projects}/${projectId}/fields`, field));
	}

	/**
	 * @param fieldId - The field.
	 * @param changes - Its new name or its new place.
	 * @returns Success, or the code of the refusal.
	 */
	public async update(fieldId: string, changes: Readonly<UpdateFieldRequest>): Promise<ApiResult> {
		return this.change(this.http.patch(`${API_PATHS.fields}/${fieldId}`, changes));
	}

	/**
	 * Deletes a field with its values.
	 *
	 * @param fieldId - The field.
	 * @param used - On how many tasks the person was told that it has a value.
	 * @returns Success, or the code of the refusal: `usage_changed` when more tasks have one.
	 */
	public async remove(fieldId: string, used: number | null): Promise<ApiResult> {
		const body: DeleteUsedRequest = { used };
		return this.change(this.http.delete(`${API_PATHS.fields}/${fieldId}`, { body }));
	}

	public async createOption(fieldId: string, name: string): Promise<ApiResult> {
		const body: CreateOptionRequest = { name };
		return this.change(this.http.post(`${API_PATHS.fields}/${fieldId}/options`, body));
	}

	public async updateOption(
		optionId: string,
		changes: Readonly<UpdateFieldRequest>,
	): Promise<ApiResult> {
		return this.change(this.http.patch(`${API_PATHS.fieldOptions}/${optionId}`, changes));
	}

	/**
	 * Deletes an option and empties the field where it is chosen.
	 *
	 * @param optionId - The option.
	 * @param used - On how many tasks the person was told that it is chosen.
	 * @returns Success, or the code of the refusal: `usage_changed` when more tasks chose it.
	 */
	public async removeOption(optionId: string, used: number): Promise<ApiResult> {
		const body: DeleteUsedRequest = { used };
		return this.change(this.http.delete(`${API_PATHS.fieldOptions}/${optionId}`, { body }));
	}

	/**
	 * @param taskId - The task or sub-task.
	 * @param fieldId - A field of its project.
	 * @param value - The value with the type of the field; null empties it.
	 * @returns Success, or the code of the refusal.
	 */
	public async setValue(
		taskId: string,
		fieldId: string,
		value: Readonly<SetFieldValueRequest>,
	): Promise<ApiResult> {
		return this.change(this.http.put(`${API_PATHS.tasks}/${taskId}/fields/${fieldId}`, value));
	}

	private async change(request: Observable<unknown>): Promise<ApiResult> {
		const sent = await sendRequest(request);
		if (!sent.ok) return sent;
		this.projects.reload();
		return { ok: true, value: undefined };
	}
}
