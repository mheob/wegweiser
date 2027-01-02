/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables and the shared types are mutable */
import { HttpClient, httpResource, type HttpResourceRef } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, Injector, type Signal } from '@angular/core';
import {
	type ApiErrorCode,
	API_PATHS,
	type ConfirmWeeksRequest,
	type CreatedResponse,
	createdResponseSchema,
	type CreateMaintenanceRequest,
	type DoneMaintenanceRequest,
	type DropMaintenanceRequest,
	type DropWeeksRequest,
	type MaintenanceAnnouncedRequest,
	type MaintenanceAppointmentRequest,
	type MaintenanceDetail,
	maintenanceDetailSchema,
	type MaintenanceDueRequest,
	type MaintenanceListResponse,
	maintenanceListResponseSchema,
	type MaintenanceOutageRequest,
	type MaintenancePeopleResponse,
	maintenancePeopleResponseSchema,
	type MaintenanceReportRequest,
	type MaintenanceRevisionRequest,
	type PastMaintenanceRequest,
	type RecordMaintenanceRequest,
	type ResetWeeksRequest,
	type ResumeMaintenanceRequest,
	type UpdateMaintenanceRequest,
} from '@wegweiser/shared';
import type { Observable } from 'rxjs';

import { type ApiResult, REQUEST_FAILED, sendRequest } from '#/api/api-result';
import { reloader } from '#/api/reloader';
import { SessionStore } from '#/auth/session-store';
import { FileReloads } from '#/files/file-reloads';
import { ProvidersApi } from '#/providers/providers-api';

/** The refusals after which what is shown is older than what is stored. */
export const OUTDATED: ReadonlySet<ApiErrorCode> = new Set<ApiErrorCode>([
	'maintenance_changed',
	'maintenance_date_closed',
	'maintenance_logged',
	'maintenance_not_reversible',
	'not_assignable',
	'not_found',
]);

/** What the api does with a resource after a change. */
interface Held {
	readonly drop: () => void;
	readonly reload: () => void;
}

/**
 * @param resource - A resource; call it in an injection context.
 * @returns How to forget what it loaded, and how to load it again.
 */
function held<T>(resource: HttpResourceRef<T | undefined>): Held {
	return {
		drop: () => {
			resource.set(undefined);
		},
		reload: reloader(resource).reload,
	};
}

/**
 * The maintenance. Every answer is checked against its schema. A change loads the list, the people
 * and every open entry again. The answers hold names of people: they belong to the account that was
 * signed in and go away with it, with its permission and with a 403.
 */
@Injectable({ providedIn: 'root' })
export class MaintenanceApi {
	private readonly http = inject(HttpClient);
	private readonly session = inject(SessionStore);
	/** The providers are fetched when asked for: they have a permission and a life of their own. */
	private readonly injector = inject(Injector);
	/** Who asks: null while nobody may. */
	private readonly account = computed(() =>
		this.session.can('maintenance.manage') ? (this.session.me()?.id ?? null) : null,
	);

	/** Every entry, ended ones too. */
	public readonly entries = this.resource<MaintenanceListResponse>(
		() => API_PATHS.maintenance,
		(body) => maintenanceListResponseSchema.parse(body),
	);

	/** Who can be made responsible. */
	public readonly people = this.resource<MaintenancePeopleResponse>(
		() => `${API_PATHS.maintenance}/people`,
		(body) => maintenancePeopleResponseSchema.parse(body),
	);

	private readonly lists = [held(this.entries), held(this.people)];
	/** Each resource of an entry whose owner still lives. */
	private readonly open = new Set<Held>();

	public constructor() {
		inject(FileReloads).watchMaintenance(() => {
			this.reload();
		});
	}

	/**
	 * One entry with its dates and history. Call it in an injection context, such as a field of a
	 * component: the resource lives as long as that context does.
	 *
	 * @param id - The id of the entry; an empty one asks nothing.
	 * @returns The resource; it loads again when the id changes and after every change.
	 */
	public entry(id: Signal<string>): HttpResourceRef<MaintenanceDetail | undefined> {
		const resource = this.resource<MaintenanceDetail>(
			() => (id() === '' ? undefined : `${API_PATHS.maintenance}/${id()}`),
			(body) => maintenanceDetailSchema.parse(body),
		);
		const entry = held(resource);
		this.open.add(entry);
		inject(DestroyRef).onDestroy(() => {
			this.open.delete(entry);
		});
		return resource;
	}

	/** Loads the lists and every open entry again. */
	public reload(): void {
		for (const { reload } of [...this.lists, ...this.open]) reload();
	}

	/**
	 * Reads the state of an entry now, beside the resources: for a form that keeps its values until
	 * the person asks for it.
	 *
	 * @param id - The id of the entry.
	 * @returns The entry, or the code of the refusal.
	 */
	public async latest(id: string): Promise<ApiResult<MaintenanceDetail>> {
		const sent = await this.ask(this.http.get(`${API_PATHS.maintenance}/${id}`));
		return sent.ok ? this.parseDetail(sent.value) : sent;
	}

	/**
	 * Creates an entry. When the answer is lost, it may exist all the same: everything is loaded
	 * again.
	 *
	 * @param input - The entry with its first date.
	 * @returns Its id, or the code of the refusal.
	 */
	public async create(
		input: Readonly<CreateMaintenanceRequest>,
	): Promise<ApiResult<CreatedResponse>> {
		const sent = await this.send(this.http.post(API_PATHS.maintenance, input));
		if (!sent.ok) {
			if (sent.error === 'request_failed') this.reload();
			return sent;
		}
		const parsed = createdResponseSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
	}

	public async update(
		id: string,
		input: Readonly<UpdateMaintenanceRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.change(this.http.put(`${API_PATHS.maintenance}/${id}`, input));
	}

	public async end(
		id: string,
		input: Readonly<MaintenanceRevisionRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.change(this.http.post(`${API_PATHS.maintenance}/${id}/end`, input));
	}

	public async resume(
		id: string,
		input: Readonly<ResumeMaintenanceRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.change(this.http.post(`${API_PATHS.maintenance}/${id}/resume`, input));
	}

	public async remove(id: string, input: Readonly<MaintenanceRevisionRequest>): Promise<ApiResult> {
		const url = `${API_PATHS.maintenance}/${id}`;
		const sent = await this.send(this.http.delete(url, { body: input }));
		return sent.ok ? { ok: true, value: undefined } : sent;
	}

	/**
	 * Adds an execution from before.
	 *
	 * @param id - The id of the entry.
	 * @param input - The execution, and the revision it is based on.
	 * @returns The entry after it, or the code of the refusal.
	 */
	public async addPast(
		id: string,
		input: Readonly<PastMaintenanceRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.change(this.http.post(`${API_PATHS.maintenance}/${id}/past`, input));
	}

	/**
	 * Confirms weeks of a weekly entry in one step.
	 *
	 * @param id - The id of the entry.
	 * @param input - The weeks with their results, and the revision they are based on.
	 * @returns The entry after it, with the id of the confirmation that takes the files; or the code
	 *   of the refusal.
	 */
	public async confirmWeeks(
		id: string,
		input: Readonly<ConfirmWeeksRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.change(this.http.post(`${API_PATHS.maintenance}/${id}/weeks/confirm`, input));
	}

	public async dropWeeks(
		id: string,
		input: Readonly<DropWeeksRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.change(this.http.post(`${API_PATHS.maintenance}/${id}/weeks/drop`, input));
	}

	/**
	 * Takes confirmed and dropped weeks back.
	 *
	 * @param id - The id of the entry.
	 * @param input - The weeks, and the revision they are based on.
	 * @returns The entry after it, or the code of the refusal.
	 */
	public async resetWeeks(
		id: string,
		input: Readonly<ResetWeeksRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.change(this.http.post(`${API_PATHS.maintenance}/${id}/weeks/reset`, input));
	}

	public async moveDue(
		dateId: string,
		input: Readonly<MaintenanceDueRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.changeDate(this.http.put(this.dateUrl(dateId, 'due'), input));
	}

	public async setAppointment(
		dateId: string,
		input: Readonly<MaintenanceAppointmentRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.changeDate(this.http.put(this.dateUrl(dateId, 'appointment'), input));
	}

	public async setOutage(
		dateId: string,
		input: Readonly<MaintenanceOutageRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.changeDate(this.http.put(this.dateUrl(dateId, 'outage'), input));
	}

	public async setAnnounced(
		dateId: string,
		input: Readonly<MaintenanceAnnouncedRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.changeDate(this.http.put(this.dateUrl(dateId, 'announced'), input));
	}

	public async done(
		dateId: string,
		input: Readonly<DoneMaintenanceRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.changeDate(this.http.post(this.dateUrl(dateId, 'done'), input));
	}

	public async drop(
		dateId: string,
		input: Readonly<DropMaintenanceRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.changeDate(this.http.post(this.dateUrl(dateId, 'drop'), input));
	}

	/**
	 * Corrects the record of a date that was done.
	 *
	 * @param dateId - The id of the date.
	 * @param input - The record, and the revision it is based on.
	 * @returns The entry after it, or the code of the refusal.
	 */
	public async correct(
		dateId: string,
		input: Readonly<RecordMaintenanceRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.changeDate(this.http.put(this.dateUrl(dateId, 'record'), input));
	}

	public async setReport(
		dateId: string,
		input: Readonly<MaintenanceReportRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.changeDate(this.http.put(this.dateUrl(dateId, 'report'), input));
	}

	/**
	 * Takes the closing of a date back.
	 *
	 * @param dateId - The id of the date.
	 * @param input - The revision it is based on.
	 * @returns The entry after it, or the code of the refusal.
	 */
	public async reopen(
		dateId: string,
		input: Readonly<MaintenanceRevisionRequest>,
	): Promise<ApiResult<MaintenanceDetail>> {
		return this.changeDate(this.http.post(this.dateUrl(dateId, 'reopen'), input));
	}

	private dateUrl(dateId: string, action: string): string {
		return `${API_PATHS.maintenance}/dates/${dateId}/${action}`;
	}

	/**
	 * A read for the signed-in account. The request is a new one for each account, so the resource
	 * drops the answer of the one before; without the permission, it asks nothing.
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

	private parseDetail(body: unknown): ApiResult<MaintenanceDetail> {
		const parsed = maintenanceDetailSchema.safeParse(body);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
	}

	/**
	 * @param request - A change of an entry.
	 * @returns The entry after it, or the code of the refusal.
	 */
	private async change(request: Observable<unknown>): Promise<ApiResult<MaintenanceDetail>> {
		const sent = await this.send(request);
		return sent.ok ? this.parseDetail(sent.value) : sent;
	}

	/**
	 * @param request - A change of a date.
	 * @returns As `change`; a date that is not found was removed by a change in the meantime.
	 */
	private async changeDate(request: Observable<unknown>): Promise<ApiResult<MaintenanceDetail>> {
		const result = await this.change(request);
		return !result.ok && result.error === 'not_found'
			? { error: 'maintenance_changed', ok: false }
			: result;
	}

	/**
	 * Sends a change and loads everything again after a success, or when the refusal shows that what
	 * is shown is old.
	 *
	 * @param request - The request.
	 * @returns The unchecked body, or the code of the refusal.
	 */
	private async send(request: Observable<unknown>): Promise<ApiResult<unknown>> {
		const sent = await this.ask(request);
		if (sent.ok || OUTDATED.has(sent.error)) this.reload();
		// A provider that was just archived or deleted must not stay on offer.
		if (!sent.ok && sent.error === 'not_assignable') this.injector.get(ProvidersApi).reload();
		return sent;
	}

	/**
	 * Sends a request. After a 403 everything loaded goes away at once and is asked for again: the
	 * person may have lost the permission.
	 *
	 * @param request - The request.
	 * @returns The unchecked body, or the code of the refusal.
	 */
	private async ask(request: Observable<unknown>): Promise<ApiResult<unknown>> {
		const sent = await sendRequest(request);
		if (!sent.ok && sent.error === 'forbidden') {
			for (const { drop } of [...this.lists, ...this.open]) drop();
			this.reload();
		}
		return sent;
	}
}
