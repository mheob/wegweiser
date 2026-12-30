/* oxlint-disable typescript/prefer-readonly-parameter-types -- the document types are mutable arrays */
import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { type ApiErrorCode, type RichText, sameRichText } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';

/** Why a comment was not sent or saved; `invalid` never went to the server. */
type CommentProblem = ApiErrorCode | 'invalid';

/** A new comment, or the open edit of one. */
interface CommentDraft {
	/** What the editor holds, `null` without text. */
	readonly body: RichText | null;
	/** What the edited comment said when the edit opened; `null` for a new comment. */
	readonly original: RichText | null;
	/** What is on its way to the server. */
	readonly sending: RichText | null;
	readonly problem: CommentProblem | null;
	/** It cannot be written on any more, and was shown as unsent text: leaving does not ask for it. */
	readonly locked: boolean;
	/** Changes when the editor of the new comment has to be made anew to show `body`. */
	readonly generation: number;
}

const EMPTY: CommentDraft = {
	body: null,
	generation: 0,
	locked: false,
	original: null,
	problem: null,
	sending: null,
};

/**
 * The key of a new comment ends with the separator, the key of an edit with the comment's id.
 *
 * @param key - The key of a draft.
 * @returns Whether it is the one of a new comment.
 */
const isNew = (key: string): boolean => key.endsWith('/');

/**
 * @param first - Text that was refused.
 * @param then - What was typed while it was on its way.
 * @returns Both, so that neither is lost.
 */
function joined(first: RichText | null, then: RichText | null): RichText | null {
	if (first === null || then === null) return first ?? then;
	return { content: [...first.content, ...then.content], type: 'doc' };
}

/**
 * @param key - The key of the draft.
 * @param draft - The draft.
 * @returns What was typed and is neither saved nor on its way; `null` without.
 */
function unsentText(key: string, draft: CommentDraft): RichText | null {
	const { body, original, sending } = draft;
	const known = isNew(key) ? null : (sending ?? original);
	return sameRichText(body, known) ? null : body;
}

/**
 * @param key - The key of the draft.
 * @param draft - A draft on its way, whose unsent text was taken.
 * @returns What is left of it until its answer.
 */
function onItsWay(key: string, draft: CommentDraft): CommentDraft {
	return { ...draft, body: isNew(key) ? null : draft.sending, locked: true };
}

/**
 * The comments being written. They live as long as the app, so that closing a task does not lose them,
 * and belong to the account and the task they were typed in. A key is made once, where the writing
 * starts: an answer that arrives after the account changed still goes to the one who typed. While
 * anything is on its way, or written and not locked, leaving the page asks first.
 */
@Injectable({ providedIn: 'root' })
class CommentDrafts {
	private readonly session = inject(SessionStore);
	private readonly all = signal<ReadonlyMap<string, CommentDraft>>(new Map());

	public constructor() {
		const view = inject(DOCUMENT).defaultView;
		const ask = (event: Readonly<Event>): void => {
			if (this.any()) event.preventDefault();
		};
		view?.addEventListener('beforeunload', ask);
		inject(DestroyRef).onDestroy(() => view?.removeEventListener('beforeunload', ask));
	}

	/**
	 * @param taskId - The task.
	 * @param commentId - The edited comment; none for a new one.
	 * @returns The key of the signed-in person's draft.
	 */
	public key(taskId: string, commentId = ''): string {
		return `${this.session.me()?.id ?? ''}/${taskId}/${commentId}`;
	}

	public get(key: string): CommentDraft | undefined {
		return this.all().get(key);
	}

	/**
	 * Opens the edit of a comment.
	 *
	 * @param key - The draft.
	 * @param body - What the comment says now.
	 */
	public open(key: string, body: RichText): void {
		this.put(key, { ...EMPTY, body, original: body });
	}

	/**
	 * What a problem said no longer holds once the text changes.
	 *
	 * @param key - The draft.
	 * @param body - What the editor holds.
	 */
	public set(key: string, body: RichText | null): void {
		const draft = this.get(key) ?? EMPTY;
		const problem = sameRichText(draft.body, body) ? draft.problem : null;
		this.put(key, { ...draft, body, problem });
	}

	public clear(key: string): void {
		this.all.update((all) => new Map([...all].filter(([other]) => other !== key)));
	}

	/**
	 * What was typed cannot be sent; it stays.
	 *
	 * @param key - The draft.
	 */
	public invalid(key: string): void {
		this.change(key, () => ({ problem: 'invalid' }));
	}

	/**
	 * A new comment leaves its editor at once; an edit stays open until the server agrees.
	 *
	 * @param key - The draft.
	 * @param sent - What goes to the server.
	 */
	public send(key: string, sent: RichText): void {
		this.change(key, ({ generation }) =>
			isNew(key)
				? { body: null, generation: generation + 1, problem: null, sending: sent }
				: { problem: null, sending: sent },
		);
	}

	public succeeded(key: string): void {
		const draft = this.get(key);
		if (draft === undefined) return;
		if (!isNew(key) && sameRichText(draft.body, draft.sending)) this.clear(key);
		else this.put(key, { ...draft, original: draft.sending, sending: null });
	}

	public refused(key: string, problem: ApiErrorCode): void {
		this.change(key, ({ body, generation, sending }) =>
			isNew(key)
				? { body: joined(sending, body), generation: generation + 1, problem, sending: null }
				: { problem, sending: null },
		);
	}

	/**
	 * @param taskId - The task.
	 * @returns The ids of its comments whose edit is open.
	 */
	public editsOf(taskId: string): string[] {
		const prefix = this.key(taskId);
		return [...this.all().keys()]
			.filter((key) => key.startsWith(prefix) && key !== prefix)
			.map((key) => key.slice(prefix.length));
	}

	/**
	 * Takes what was written on a task that is gone, or out of reach. A draft on its way stays until
	 * its answer, so that a refusal still says what was sent, but leaving no longer asks for it.
	 *
	 * @param taskId - The task.
	 * @returns The texts that nothing else would show any more.
	 */
	public takeUnsent(taskId: string): RichText[] {
		const prefix = this.key(taskId);
		const found = [...this.all()].filter(([key]) => key.startsWith(prefix));
		this.discard(taskId);
		for (const [key, draft] of found) {
			if (draft.sending !== null) this.put(key, onItsWay(key, draft));
		}
		return found.flatMap(([key, draft]) => unsentText(key, draft) ?? []);
	}

	/**
	 * Forgets what was written on a task that is gone.
	 *
	 * @param taskId - The task.
	 */
	public discard(taskId: string): void {
		const prefix = this.key(taskId);
		this.all.update((all) => new Map([...all].filter(([key]) => !key.startsWith(prefix))));
	}

	/**
	 * @param key - The draft.
	 * @param locked - Whether it can no longer be written on.
	 */
	public lock(key: string, locked: boolean): void {
		if (this.get(key)?.locked === !locked) this.change(key, () => ({ locked }));
	}

	/**
	 * Closes the edits that changed nothing: kept, one could later replace a newer text.
	 *
	 * @param prefix - The key of the new comment of the task.
	 */
	public closeUnchanged(prefix: string): void {
		for (const [key, { body, original, sending }] of this.all()) {
			const edit = key !== prefix && key.startsWith(prefix);
			if (edit && sending === null && sameRichText(body, original)) this.clear(key);
		}
	}

	/** @returns Whether anything would be lost with the page. */
	public any(): boolean {
		return [...this.all()].some(([key, { body, locked, original, sending }]) => {
			if (sending !== null) return true;
			if (locked) return false;
			return isNew(key) ? body !== null : !sameRichText(body, original);
		});
	}

	private put(key: string, draft: CommentDraft): void {
		this.all.update((all) => new Map(all).set(key, draft));
	}

	private change(key: string, changes: (draft: CommentDraft) => Partial<CommentDraft>): void {
		const draft = this.get(key);
		if (draft !== undefined) this.put(key, { ...draft, ...changes(draft) });
	}
}

export type { CommentDraft, CommentProblem };
export { CommentDrafts };
