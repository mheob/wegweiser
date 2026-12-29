/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables are mutable */
import {
	HttpClient,
	HttpErrorResponse,
	httpResource,
	type HttpResourceRef,
	HttpStatusCode,
} from '@angular/common/http';
import {
	computed,
	DestroyRef,
	effect,
	inject,
	Injectable,
	type Signal,
	signal,
	untracked,
} from '@angular/core';
import type {
	CreatedResponse,
	CreateProjectRequest,
	CreateSectionRequest,
	DeleteSectionRequest,
	ProjectDetail,
	ProjectHistoryResponse,
	ProjectListResponse,
	ProjectPeopleResponse,
	RenameProjectRequest,
	RightsResponse,
	SetRightsRequest,
	UpdateSectionRequest,
} from '@wegweiser/shared';
import {
	API_PATHS,
	createdResponseSchema,
	projectDetailSchema,
	projectHistoryResponseSchema,
	projectListResponseSchema,
	projectPeopleResponseSchema,
	rightsResponseSchema,
} from '@wegweiser/shared';
import type { Observable } from 'rxjs';

import { type ApiResult, REQUEST_FAILED, sendRequest } from '#/api/api-result';
import { SessionStore } from '#/auth/session-store';

/**
 * @param error - What a resource failed with.
 * @returns Whether the API answered that there is no such thing for this person.
 */
function isGone(error: unknown): boolean {
	const notFound: number = HttpStatusCode.NotFound;
	return error instanceof HttpErrorResponse && error.status === notFound;
}

/**
 * Asks a resource to load again. `reload()` does nothing while the resource loads, and the answer on
 * its way may be older than a change: the wish is kept until the resource has settled. Call it in an
 * injection context; it ends with that context.
 *
 * A resource that answered 404 is gone for good: it is not asked again, so a later failure, such as
 * offline, cannot take the place of that answer and bring back what was loaded before it.
 *
 * @param resource - The resource.
 * @returns The function that asks.
 */
function reloader(resource: HttpResourceRef<unknown>): () => void {
	const stale = signal(false);
	effect(() => {
		if (!stale() || resource.isLoading()) return;
		stale.set(false);
		untracked(() => {
			if (!isGone(resource.error())) resource.reload();
		});
	});
	return () => {
		stale.set(true);
	};
}

/**
 * Projects, their sections and their rights. Every answer is checked against its schema. A successful
 * change loads the list and every open project again. What was loaded belongs to the account that was
 * signed in: another account starts empty.
 */
@Injectable({ providedIn: 'root' })
export class ProjectsApi {
	private readonly http = inject(HttpClient);
	private readonly session = inject(SessionStore);
	/** Changes with the account only, not when the same person is loaded again. */
	private readonly account = computed(() => this.session.me()?.id ?? null);

	public readonly projects = this.resource<ProjectListResponse>(
		() => API_PATHS.projects,
		(body) => projectListResponseSchema.parse(body),
	);

	private readonly reloadList = reloader(this.projects);
	/** The reload of each project resource whose owner still lives. */
	private readonly open = new Set<() => void>();

	/**
	 * One project with its sections and tasks. Call it in an injection context, such as a field of a
	 * component: the resource lives as long as that context does.
	 *
	 * @param id - The id of the project.
	 * @returns The resource; it loads again when the id changes and after every change.
	 */
	public project(id: Signal<string>): HttpResourceRef<ProjectDetail | undefined> {
		return this.watch<ProjectDetail>(
			() => (id() === '' ? undefined : `${API_PATHS.projects}/${id()}`),
			(body) => projectDetailSchema.parse(body),
		);
	}

	/**
	 * @param id - The id of a project the person may manage.
	 * @returns Its rights per role and per person; loads again as `project` does.
	 */
	public rights(id: Signal<string>): HttpResourceRef<RightsResponse | undefined> {
		return this.watch<RightsResponse>(
			() => `${API_PATHS.projects}/${id()}/rights`,
			(body) => rightsResponseSchema.parse(body),
		);
	}

	/**
	 * One load of the rights as they are now, to build a save on: `rights` may be older.
	 *
	 * @param id - The id of a project the person may manage.
	 * @returns The rights, or the code of the refusal.
	 */
	public async loadRights(id: string): Promise<ApiResult<RightsResponse>> {
		const sent = await sendRequest(this.http.get(`${API_PATHS.projects}/${id}/rights`));
		if (!sent.ok) return sent;
		const parsed = rightsResponseSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
	}

	/**
	 * @param id - The id of a project the person may manage.
	 * @returns Everyone who may get an exception, with or without access to the project.
	 */
	public candidates(id: Signal<string>): HttpResourceRef<ProjectPeopleResponse | undefined> {
		return this.watch<ProjectPeopleResponse>(
			() => `${API_PATHS.projects}/${id()}/rights/candidates`,
			(body) => projectPeopleResponseSchema.parse(body),
		);
	}

	/**
	 * @param id - The id of a project.
	 * @returns Its deleted tasks, newest first.
	 */
	public history(id: Signal<string>): HttpResourceRef<ProjectHistoryResponse | undefined> {
		return this.watch<ProjectHistoryResponse>(
			() => `${API_PATHS.projects}/${id()}/history`,
			(body) => projectHistoryResponseSchema.parse(body),
		);
	}

	/**
	 * A read that belongs to the projects, such as one task: it loads again after every change, as
	 * the list does. Call it in an injection context.
	 *
	 * @param url - The address; it may read signals. `undefined` asks nothing.
	 * @param parse - The check of the answer.
	 * @returns The resource.
	 */
	public watch<T>(
		url: () => string | undefined,
		parse: (body: unknown) => T,
	): HttpResourceRef<T | undefined> {
		const resource = this.resource<T>(url, parse);
		const reload = reloader(resource);
		this.open.add(reload);
		inject(DestroyRef).onDestroy(() => {
			this.open.delete(reload);
		});
		return resource;
	}

	/** Loads the list and every open project again, after a change elsewhere or a stale answer. */
	public reload(): void {
		this.reloadList();
		for (const reload of this.open) reload();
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
	 * A read for the signed-in account. The request is a new one for each account, so the resource
	 * drops the answer of the one before; signed out, it asks nothing.
	 *
	 * @param url - The address; it may read signals.
	 * @param parse - The check of the answer.
	 * @returns The resource.
	 */
	private resource<T>(
		url: () => string | undefined,
		parse: (body: unknown) => T,
	): HttpResourceRef<T | undefined> {
		const request = computed(() => {
			const address = this.account() === null ? undefined : url();
			return address === undefined ? undefined : { url: address };
		});
		return httpResource<T>(() => request(), { parse });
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
