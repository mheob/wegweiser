/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { Provider } from '@angular/core';
import type { ApiErrorCode, UploadTicket } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { AttachmentsApi, type SendOptions } from '#/files/attachments-api';
import { type FileOwner, filePath } from '#/files/file-owner';
import { deferred } from '#/tasks/testing/settled';

type AttachmentMethod = 'announce' | 'confirm' | 'remove' | 'send';

/** One call of the fake. */
interface AttachmentCall {
	readonly args: readonly unknown[];
	readonly method: AttachmentMethod;
	/** What the file belongs to; `null` for `send`, which is not told. */
	readonly owner: FileOwner | null;
	/** Answers a held call. */
	readonly answer: (refusal?: ApiErrorCode) => void;
	/** Tells how much of a file has been sent. */
	readonly progress: (share: number) => void;
}

interface AttachmentAnswers {
	/** These calls wait until the spec answers them. */
	readonly hold?: readonly AttachmentMethod[];
	/** These calls are refused with a code. */
	readonly refuse?: Readonly<Partial<Record<AttachmentMethod, ApiErrorCode>>>;
	/** How much of a held file is sent already. */
	readonly sent?: number;
}

const noProgress = (): void => undefined;

/** An `AttachmentsApi` for stories and specs: it records the calls and answers them. */
class FakeAttachmentsApi {
	public readonly calls: AttachmentCall[] = [];
	private announced = 0;

	public constructor(private readonly answers: AttachmentAnswers) {}

	/**
	 * @param method - A kind of call.
	 * @returns The calls of that kind.
	 */
	public of(method: AttachmentMethod): AttachmentCall[] {
		return this.calls.filter((call) => call.method === method);
	}

	public async announce(owner: FileOwner, file: unknown): Promise<ApiResult<UploadTicket>> {
		this.announced += 1;
		const id = `file-${this.announced}`;
		const result = await this.call('announce', [owner.id, file], { owner });
		if (!result.ok) return result;
		return { ok: true, value: { id, upload: { headers: {}, url: `/api/uploads/${id}` } } };
	}

	public async send(
		target: UploadTicket['upload'],
		file: File,
		{ progress, signal }: SendOptions,
	): Promise<ApiResult> {
		const result = this.call('send', [target, file], { progress });
		signal.addEventListener('abort', () => {
			this.calls.find(({ args }) => args[0] === target)?.answer('upload_failed');
		});
		if (this.answers.sent !== undefined) progress(this.answers.sent);
		return result;
	}

	public async confirm(owner: FileOwner, id: string): Promise<ApiResult> {
		return this.call('confirm', [id], { owner });
	}

	public async remove(owner: FileOwner, id: string): Promise<ApiResult> {
		return this.call('remove', [id], { owner });
	}

	public address(owner: FileOwner, id: string): string {
		return `${filePath(owner, id)}/file`;
	}

	private async call(
		method: AttachmentMethod,
		args: readonly unknown[],
		{
			owner = null,
			progress = noProgress,
		}: Partial<Pick<AttachmentCall, 'owner' | 'progress'>> = {},
	): Promise<ApiResult> {
		const { promise, resolve } = deferred<ApiErrorCode | undefined>();
		this.calls.push({ answer: resolve, args, method, owner, progress });
		if (this.answers.hold?.includes(method) !== true) resolve(this.answers.refuse?.[method]);
		const refusal = await promise;
		return refusal === undefined ? { ok: true, value: undefined } : { error: refusal, ok: false };
	}
}

/**
 * @param answers - How the calls are answered.
 * @param created - Receives the fake, so a story or spec can read what it got.
 * @returns A provider that puts the fake in place of `AttachmentsApi`.
 */
function provideAttachments(
	answers: AttachmentAnswers = {},
	created?: (fake: FakeAttachmentsApi) => void,
): Provider {
	return {
		provide: AttachmentsApi,
		useFactory: () => {
			const fake = new FakeAttachmentsApi(answers);
			created?.(fake);
			return fake;
		},
	};
}

/**
 * @param name - The name of the file.
 * @param size - How many bytes it claims to have.
 * @returns An invented file; nothing of that size is made.
 */
function exampleFile(name: string, size = 2048): File {
	const file = new File(['x'], name);
	Object.defineProperty(file, 'size', { value: size });
	return file;
}

export type { AttachmentAnswers, FakeAttachmentsApi };
export { exampleFile, provideAttachments };
