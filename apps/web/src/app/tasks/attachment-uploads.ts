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
	type MessageKey,
	type UploadTicket,
} from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { PendingWork } from '#/auth/pending-work';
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
	/** The announced file that may be attached already: its confirmation was sent, and it is not gone. */
	readonly confirming: string | null;
}

/** A task that was shown. */
interface Shown {
	readonly name: string;
	/** What shows it now, `null` once closed. */
	readonly owner: object | null;
}

const SIGNED_OUT: ApiResult<never> = { error: 'unauthenticated', ok: false };

/** After these the announced file is gone. After any other it may be attached, or still can be. */
const GONE: ReadonlySet<ApiErrorCode> = new Set(['not_found', 'upload_failed']);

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
		const sending = (): boolean => this.all().some(({ state }) => state === 'sending');
		const ask = (event: Readonly<Event>): void => {
			if (sending()) event.preventDefault();
		};
		inject(PendingWork).watch(sending);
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
	 * @param refusal - Why nothing can be attached any more: the files are only named with it.
	 */
	public add(taskId: string, files: readonly File[], refusal: ApiErrorCode | null = null): void {
		const entries = files.map((file): Entry => {
			this.added += 1;
			const name = cleanFileName(file.name);
			const problem = refusal ?? problemOf(file, name);
			return {
				account: this.account(),
				confirming: null,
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
	 * Stops an upload and forgets it, or forgets a failed one. What arrived of it is removed.
	 *
	 * @param id - The upload.
	 */
	public cancel(id: string): void {
		const entry = this.all().find((other) => other.id === id);
		// One on its way removes its file itself, once it knows what became of it.
		const waits = this.running.has(id);
		this.forget(id);
		if (entry === undefined || waits || entry.confirming === null) return;
		// oxlint-disable-next-line eslint/no-void -- it reports its own failure
		void this.takeBack(entry, entry.confirming);
	}

	/**
	 * Tries a failed file again: only its confirmation when that had no clear answer.
	 *
	 * @param id - The upload.
	 */
	public retry(id: string): void {
		const entry = this.all().find((other) => other.id === id);
		if (entry?.state !== 'failed' || !entry.retryable || !this.isOwn(entry)) return;
		this.change(id, { problem: null, state: 'sending' });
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
		for (const { id } of this.uploads(taskId)()) this.forget(id);
	}

	/**
	 * Hands on the files for a task that is gone, or out of reach: nothing else would show them.
	 *
	 * @param taskId - The task.
	 */
	public giveUp(taskId: string): void {
		for (const entry of this.all()) {
			if (this.isOwn(entry, taskId)) {
				this.forget(entry.id);
				if (entry.retryable) this.report(entry, 'not_found');
			}
		}
	}

	/**
	 * Notes which files a loaded task lists. An upload among them has arrived, although the answer to
	 * its confirmation was lost or is still on its way: it goes, and its file stays.
	 *
	 * @param taskId - The task.
	 * @param listed - The ids of its files.
	 */
	public arrive(taskId: string, listed: readonly string[]): void {
		const arrived = (entry: Entry): boolean =>
			this.isOwn(entry, taskId) && entry.confirming !== null && listed.includes(entry.confirming);
		// Not stopped: `confirm` would take a stopped one for cancelled, and remove the file.
		if (this.all().some((entry) => arrived(entry))) {
			this.all.update((all) => all.filter((entry) => !arrived(entry)));
		}
	}

	private isListed(id: string): boolean {
		return this.all().some((entry) => entry.id === id);
	}

	private forget(id: string): void {
		this.stop(id);
		this.all.update((all) => all.filter((entry) => entry.id !== id));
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
		// The task lists it already.
		if (!this.isListed(entry.id)) return;
		if (result.ok) this.forget(entry.id);
		else this.fail(entry, result.error);
	}

	private async transfer(entry: Entry, stop: AbortSignal): Promise<ApiResult> {
		if (entry.confirming !== null) {
			const result = await this.confirm(entry, entry.confirming, stop);
			// Only one that is gone starts over: otherwise there could be a second file.
			if (result.ok || !GONE.has(result.error)) return result;
			if (stop.aborted || !this.isListed(entry.id)) return result;
		}
		return this.upload(entry, stop);
	}

	private async upload(entry: Entry, stop: AbortSignal): Promise<ApiResult> {
		const { file, name, taskId } = entry;
		const { size, type } = file;
		const ticket = await this.api.announce(taskId, { name, size, type });
		if (!ticket.ok) return ticket;
		const { id } = ticket.value;
		const sent = await this.deliver(entry, ticket.value, stop);
		if (sent.ok && !stop.aborted) return this.confirm(entry, id, stop);
		// Never confirmed: if this does not get through, the daily job removes it.
		// oxlint-disable-next-line eslint/no-void -- nobody waits for it, and it does not throw
		if (this.isOwn(entry)) void this.api.remove(id);
		return sent;
	}

	private async deliver(
		entry: Entry,
		{ upload }: UploadTicket,
		stop: AbortSignal,
	): Promise<ApiResult> {
		// The account may have changed before the effect saw it.
		if (stop.aborted || !this.isOwn(entry)) return SIGNED_OUT;
		const progress = (share: number): void => {
			this.change(entry.id, { progress: share });
		};
		progress(0);
		return this.api.send(upload, entry.file, { progress, signal: stop });
	}

	/**
	 * Confirming twice is harmless. Unless it is gone, the file may be attached, and the daily job
	 * removes only what was never confirmed: so its id is kept, for another try or to take it back.
	 *
	 * @param entry - The upload.
	 * @param id - The announced file.
	 * @param stop - Whether it was cancelled meanwhile.
	 * @returns The answer.
	 */
	private async confirm(entry: Entry, id: string, stop: AbortSignal): Promise<ApiResult> {
		if (stop.aborted || !this.isOwn(entry)) return SIGNED_OUT;
		this.change(entry.id, { confirming: id });
		const result = await this.api.confirm(id);
		if (!result.ok && GONE.has(result.error)) {
			this.change(entry.id, { confirming: null });
			return result;
		}
		// Cancelled meanwhile. One that only stopped because the account changed is still in the list.
		// One that arrived is not, but was never stopped.
		const cancelled = !this.isListed(entry.id) && !this.running.has(entry.id);
		if (cancelled) await this.takeBack(entry, id);
		return result;
	}

	/**
	 * Removes the file of a cancelled upload that may be attached.
	 *
	 * @param entry - The upload.
	 * @param id - The announced file.
	 */
	private async takeBack(entry: Entry, id: string): Promise<void> {
		if (!this.isOwn(entry)) return;
		const removed = await this.api.remove(id);
		if (removed.ok || removed.error === 'not_found') return;
		this.report(entry, removed.error, 'tasks.attachments.notRemoved');
	}

	private fail(entry: Entry, code: ApiErrorCode): void {
		this.change(entry.id, { problem: code, state: 'failed' });
		const task = this.tasks.get(this.key(entry.account, entry.taskId));
		const seen = this.isOwn(entry) && (task?.owner ?? null) !== null;
		if (!seen) this.report(entry, code);
		// What is shown is out of date, or the rights changed.
		this.projects.reload();
	}

	private report(
		{ account, name: text, taskId }: Entry,
		code: ApiErrorCode,
		reason?: MessageKey,
	): void {
		const name = this.tasks.get(this.key(account, taskId))?.name ?? '';
		const field = 'tasks.attachments.heading';
		this.lostSaves.add({ account, code, field, name, reason, text });
	}

	private isOwn(entry: Entry, taskId = entry.taskId): boolean {
		return entry.account === this.account() && entry.taskId === taskId;
	}

	private key(account: string, taskId: string): string {
		return `${account}/${taskId}`;
	}

	private change(id: string, changes: Partial<Entry>): void {
		this.all.update((all) =>
			all.map((entry) => (entry.id === id ? { ...entry, ...changes } : entry)),
		);
	}
}

export type { Upload, UploadProblem };
export { AttachmentUploads };
