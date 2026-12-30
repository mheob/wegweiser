/* oxlint-disable typescript/prefer-readonly-parameter-types -- files are mutable */
import { DOCUMENT } from '@angular/common';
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
import {
	type ApiErrorCode,
	attachmentType,
	cleanFileName,
	MAX_ATTACHMENT_BYTES,
	type UploadTicket,
} from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { SessionStore } from '#/auth/session-store';
import { ProjectsApi } from '#/projects/projects-api';
import { AttachmentsApi } from '#/tasks/attachments-api';
import { LostSaves } from '#/tasks/lost-saves';

/** Why a file never went to the server. */
type FileProblem = 'empty' | 'tooLarge' | 'type';
type UploadProblem = ApiErrorCode | FileProblem;

/** A file on its way, or one that did not arrive. */
interface Upload {
	readonly id: string;
	readonly name: string;
	/** How much has been sent, from 0 to 1. */
	readonly progress: number;
	readonly state: 'failed' | 'sending';
	readonly problem: UploadProblem | null;
	/** Whether another try can help. */
	readonly retryable: boolean;
}

interface Entry extends Upload {
	/** Who chose the file. */
	readonly account: string;
	readonly file: File;
	readonly taskId: string;
}

/** A task that was shown. */
interface Shown {
	readonly name: string;
	/** What shows it now, `null` once closed. */
	readonly owner: object | null;
}

const SIGNED_OUT: ApiResult<never> = { error: 'unauthenticated', ok: false };

/**
 * @param file - A chosen file.
 * @param name - Its name as the API keeps it.
 * @returns Why the API would refuse it, or `null`.
 */
function problemOf(file: File, name: string): FileProblem | null {
	if (attachmentType(name, file.type) === null) return 'type';
	// Not `file.size`: the linter takes it for the size of a collection.
	const { size: bytes } = file;
	if (bytes > MAX_ATTACHMENT_BYTES) return 'tooLarge';
	return bytes > 0 ? null : 'empty';
}

/**
 * The files being attached to tasks. They live as long as the app, so that closing a task does not
 * stop them, and belong to the account and the task they were chosen for. A failure after the task
 * was closed goes to `LostSaves`. While anything is sending, leaving the page asks first.
 */
@Injectable({ providedIn: 'root' })
class AttachmentUploads {
	private readonly api = inject(AttachmentsApi);
	private readonly lostSaves = inject(LostSaves);
	private readonly projects = inject(ProjectsApi);
	private readonly session = inject(SessionStore);
	private readonly account = computed(() => this.session.me()?.id ?? '');
	private readonly all = signal<readonly Entry[]>([]);
	/** What ends each upload on its way. */
	private readonly running = new Map<string, AbortController>();
	private readonly tasks = new Map<string, Shown>();
	private added = 0;

	public constructor() {
		const view = inject(DOCUMENT).defaultView;
		const ask = (event: Readonly<Event>): void => {
			if (this.all().some(({ state }) => state === 'sending')) event.preventDefault();
		};
		view?.addEventListener('beforeunload', ask);
		inject(DestroyRef).onDestroy(() => view?.removeEventListener('beforeunload', ask));
		// Another account is signed in, or none: nothing goes on in its name.
		effect(() => {
			const account = this.account();
			untracked(() => {
				for (const entry of this.all()) {
					if (entry.state === 'sending' && entry.account !== account) {
						this.stop(entry.id);
						this.fail(entry, 'unauthenticated');
					}
				}
			});
		});
	}

	/**
	 * @param taskId - The task.
	 * @returns The signed-in person's files for it that are not there yet, in the order chosen.
	 */
	public uploads(taskId: string): Signal<readonly Upload[]> {
		return computed(() => this.all().filter((entry) => this.isOwn(entry, taskId)));
	}

	/**
	 * Uploads files side by side. One that the API would refuse is not sent.
	 *
	 * @param taskId - The task.
	 * @param files - What the person chose.
	 */
	public add(taskId: string, files: readonly File[]): void {
		const entries = files.map((file): Entry => {
			this.added += 1;
			const name = cleanFileName(file.name);
			const problem = problemOf(file, name);
			return {
				account: this.account(),
				file,
				id: `upload-${this.added}`,
				name,
				problem,
				progress: 0,
				retryable: problem === null,
				state: problem === null ? 'sending' : 'failed',
				taskId,
			};
		});
		this.all.update((all) => [...all, ...entries]);
		for (const entry of entries) if (entry.problem === null) this.start(entry);
	}

	/**
	 * Stops an upload and forgets it, or forgets a failed one.
	 *
	 * @param id - The upload.
	 */
	public cancel(id: string): void {
		this.stop(id);
		this.all.update((all) => all.filter((entry) => entry.id !== id));
	}

	/**
	 * Sends a failed file again, from its start.
	 *
	 * @param id - The upload.
	 */
	public retry(id: string): void {
		const entry = this.all().find((other) => other.id === id);
		if (entry?.state !== 'failed' || !entry.retryable || !this.isOwn(entry)) return;
		this.change(id, { problem: null, progress: 0, state: 'sending' });
		this.start(entry);
	}

	/**
	 * Notes that a task is shown: its failures are seen there. Call it again when the task changes.
	 *
	 * @param owner - What shows it.
	 * @param task - The task.
	 * @param task.id - Its id.
	 * @param task.name - Its name, for a failure after it was closed.
	 */
	public open(owner: object, { id, name }: { readonly id: string; readonly name: string }): void {
		const key = this.key(this.account(), id);
		if (this.tasks.get(key)?.owner !== owner) this.close(owner);
		this.tasks.set(key, { name, owner });
	}

	/** @param owner - What showed a task and is gone; the files refused here were seen in it. */
	public close(owner: object): void {
		for (const [key, task] of this.tasks) {
			if (task.owner === owner) {
				this.tasks.set(key, { ...task, owner: null });
				this.all.update((all) =>
					all.filter((entry) => entry.retryable || this.key(entry.account, entry.taskId) !== key),
				);
			}
		}
	}

	/**
	 * Stops and forgets the files for a task that was deleted here.
	 *
	 * @param taskId - The task.
	 */
	public discard(taskId: string): void {
		for (const { id } of this.uploads(taskId)()) this.cancel(id);
	}

	/**
	 * Hands on the files for a task that is gone, or out of reach: nothing else would show them.
	 *
	 * @param taskId - The task.
	 */
	public giveUp(taskId: string): void {
		for (const entry of this.all()) {
			if (this.isOwn(entry, taskId)) {
				this.cancel(entry.id);
				if (entry.retryable) this.report(entry, 'not_found');
			}
		}
	}

	private start(entry: Entry): void {
		const controller = new AbortController();
		this.running.set(entry.id, controller);
		// oxlint-disable-next-line eslint/no-void -- its end shows in the list; it does not throw
		void this.run(entry, controller.signal);
	}

	private stop(id: string): void {
		this.running.get(id)?.abort();
		this.running.delete(id);
	}

	private async run(entry: Entry, stop: AbortSignal): Promise<void> {
		const result = await this.transfer(entry, stop);
		// Whoever stopped it has said what becomes of it.
		if (stop.aborted) return;
		this.running.delete(entry.id);
		if (result.ok) this.cancel(entry.id);
		else this.fail(entry, result.error);
	}

	private async transfer(entry: Entry, stop: AbortSignal): Promise<ApiResult> {
		const { file, name, taskId } = entry;
		const { size, type } = file;
		const ticket = await this.api.announce(taskId, { name, size, type });
		if (!ticket.ok) return ticket;
		const result = await this.deliver(entry, ticket.value, stop);
		if (result.ok && !stop.aborted) return result;
		// Also after a confirmation whose answer was lost: trying again must not make a second file.
		// What stays behind without a connection is removed by the daily job.
		// oxlint-disable-next-line eslint/no-void -- nobody waits for it, and it does not throw
		if (this.isOwn(entry)) void this.api.remove(ticket.value.id);
		return result;
	}

	private async deliver(
		entry: Entry,
		{ id, upload }: UploadTicket,
		stop: AbortSignal,
	): Promise<ApiResult> {
		// Asked before each request: the account may have changed before the effect saw it.
		if (stop.aborted || !this.isOwn(entry)) return SIGNED_OUT;
		const progress = (share: number): void => {
			this.change(entry.id, { progress: share });
		};
		const sent = await this.api.send(upload, entry.file, { progress, signal: stop });
		if (!sent.ok) return sent;
		return this.isOwn(entry) ? this.api.confirm(id) : SIGNED_OUT;
	}

	private fail(entry: Entry, code: ApiErrorCode): void {
		this.change(entry.id, { problem: code, state: 'failed' });
		const task = this.tasks.get(this.key(entry.account, entry.taskId));
		const seen = this.isOwn(entry) && (task?.owner ?? null) !== null;
		if (!seen) this.report(entry, code);
		// What is shown is out of date, or the rights changed.
		this.projects.reload();
	}

	private report({ account, name: text, taskId }: Entry, code: ApiErrorCode): void {
		const name = this.tasks.get(this.key(account, taskId))?.name ?? '';
		this.lostSaves.add({ account, code, field: 'tasks.attachments.heading', name, text });
	}

	private isOwn(entry: Entry, taskId = entry.taskId): boolean {
		return entry.account === this.account() && entry.taskId === taskId;
	}

	private key(account: string, taskId: string): string {
		return `${account}/${taskId}`;
	}

	private change(id: string, changes: Partial<Upload>): void {
		this.all.update((all) =>
			all.map((entry) => (entry.id === id ? { ...entry, ...changes } : entry)),
		);
	}
}

export type { Upload, UploadProblem };
export { AttachmentUploads };
