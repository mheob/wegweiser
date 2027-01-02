/* oxlint-disable typescript/prefer-readonly-parameter-types -- RxJS observables and files are mutable */
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
	type CreateAttachmentRequest,
	type UploadTicket,
	uploadTicketSchema,
} from '@wegweiser/shared';
import type { Observable } from 'rxjs';

import { type ApiResult, REQUEST_FAILED, sendRequest } from '#/api/api-result';
import { type FileOwner, filePath, filesPath } from '#/files/file-owner';
import { FileReloads } from '#/files/file-reloads';

const HTTP_OK = 200;
const HTTP_REDIRECT = 300;
const UPLOAD_FAILED: ApiResult<never> = { error: 'upload_failed', ok: false };

interface SendOptions {
	/** Receives how much has been sent, from 0 to 1. */
	readonly progress: (share: number) => void;
	/** Ends the request. */
	readonly signal: AbortSignal;
}

/**
 * @param request - The request.
 * @param target - Where and how, from the ticket.
 */
function open(request: XMLHttpRequest, target: UploadTicket['upload']): void {
	request.open('PUT', target.url);
	for (const [name, value] of Object.entries(target.headers)) request.setRequestHeader(name, value);
}

/**
 * @param request - A request that is about to be sent.
 * @returns Its end: success, or `upload_failed`.
 */
async function ended(request: XMLHttpRequest): Promise<ApiResult> {
	// oxlint-disable-next-line promise/avoid-new -- `XMLHttpRequest` only has events; `fetch` tells no progress
	return new Promise((resolve) => {
		// After success, failure and abort alike; the status is 0 without an answer.
		request.addEventListener('loadend', () => {
			const ok = request.status >= HTTP_OK && request.status < HTTP_REDIRECT;
			resolve(ok ? { ok, value: undefined } : UPLOAD_FAILED);
		});
	});
}

/** The requests for files. What changes the shown files loads their owner again. */
@Injectable({ providedIn: 'root' })
class AttachmentsApi {
	private readonly http = inject(HttpClient);
	private readonly reloads = inject(FileReloads);

	/**
	 * @param owner - What the file belongs to.
	 * @param file - The name, size and type of the file.
	 * @returns Where and how to send it, or the code of the refusal.
	 */
	public async announce(
		owner: FileOwner,
		file: Readonly<CreateAttachmentRequest>,
	): Promise<ApiResult<UploadTicket>> {
		const sent = await sendRequest(this.http.post(filesPath(owner), file));
		if (!sent.ok) return sent;
		const parsed = uploadTicketSchema.safeParse(sent.value);
		return parsed.success ? { ok: true, value: parsed.data } : REQUEST_FAILED;
	}

	/**
	 * Sends the bytes to the storage. Not with `HttpClient`: the address may belong to another
	 * service, whose answers say nothing about the session.
	 *
	 * @param target - Where and how, from the ticket.
	 * @param file - The file.
	 * @param options - What the caller hears of it.
	 * @param options.progress - Receives how much has been sent.
	 * @param options.signal - Ends the request.
	 * @returns Success, or `upload_failed`.
	 */
	public async send(
		target: UploadTicket['upload'],
		file: File,
		{ progress, signal }: SendOptions,
	): Promise<ApiResult> {
		const request = new XMLHttpRequest();
		request.upload.addEventListener('progress', ({ lengthComputable, loaded, total }) => {
			if (lengthComputable && total > 0) progress(loaded / total);
		});
		signal.addEventListener('abort', () => {
			request.abort();
		});
		const answer = ended(request);
		try {
			open(request, target);
			request.send(file);
		} catch {
			// An address or header the browser refuses.
			return UPLOAD_FAILED;
		}
		return answer;
	}

	/**
	 * @param owner - What the file belongs to.
	 * @param id - An announced file whose bytes were sent.
	 * @returns Success once everyone sees it, or the code of the refusal.
	 */
	public async confirm(owner: FileOwner, id: string): Promise<ApiResult> {
		return this.change(owner, this.http.post(`${filePath(owner, id)}/confirm`, null));
	}

	public async remove(owner: FileOwner, id: string): Promise<ApiResult> {
		return this.change(owner, this.http.delete(filePath(owner, id)));
	}

	/**
	 * @param owner - What the file belongs to.
	 * @param id - A file it lists.
	 * @returns The address of its download.
	 */
	public address(owner: FileOwner, id: string): string {
		return `${filePath(owner, id)}/file`;
	}

	private async change(owner: FileOwner, request: Observable<unknown>): Promise<ApiResult> {
		const sent = await sendRequest(request);
		if (!sent.ok) return sent;
		this.reloads.reload(owner);
		return { ok: true, value: undefined };
	}
}

export type { SendOptions };
export { AttachmentsApi };
