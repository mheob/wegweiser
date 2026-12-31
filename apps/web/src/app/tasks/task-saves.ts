import { inject, Injectable } from '@angular/core';
import type { ApiErrorCode, MessageKey } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { LostSaves } from '#/tasks/lost-saves';
import { TaskRouteState } from '#/tasks/task-route-state';

/**
 * What the parts of one task panel share: their changes go one after the other, only for the account
 * that was signed in when the panel was made, and what is lost after it closed is told to the page
 * around. Provided by the panel.
 */
@Injectable()
export class TaskSaves {
	private readonly lostSaves = inject(LostSaves);
	private readonly session = inject(SessionStore);
	private readonly state = inject(TaskRouteState);
	/** What was typed belongs to this account. */
	private readonly account = this.session.me()?.id;
	private last: Promise<void> = Promise.resolve();
	/** The task was deleted here: nothing typed goes anywhere. */
	public removed = false;
	/** A new sub-task that was refused; its name is in the field again. */
	public refusedSubtask: { readonly name: string; readonly code: ApiErrorCode } | null = null;

	/** @returns Whether the account of the panel is still the one signed in. */
	public isSameAccount(): boolean {
		return this.session.me()?.id === this.account;
	}

	/**
	 * @param send - Sends one change, after those before it.
	 * @param skipped - Takes the change back where it is not sent.
	 */
	public queue(send: () => Promise<void>, skipped?: () => void): void {
		const previous = this.last;
		this.last = (async () => {
			await previous;
			// Another account meanwhile: what this one typed is not sent in its name.
			if (this.isSameAccount()) await send();
			else skipped?.();
		})();
	}

	/** @returns When what is on its way is through. */
	public async sent(): Promise<void> {
		return this.last;
	}

	/**
	 * Tells the page around the panel of the copy it is about to show.
	 *
	 * @param copy - The id of the copy and its name.
	 */
	public copied(copy: { readonly id: string; readonly name: string }): void {
		const account = this.session.me()?.id;
		if (account === undefined || account !== this.account) return;
		this.state.copied.set({ account, ...copy });
	}

	/**
	 * Tells the page around the panel of a change that the panel cannot show any more.
	 *
	 * @param lost - The name of the field as shown, why, the name of the task, whether it is still there, and
	 *   the typed text.
	 */
	public report(lost: {
		readonly code: ApiErrorCode;
		readonly field: string;
		readonly name: string;
		readonly reason?: MessageKey;
		readonly taskVisible?: boolean;
		readonly text: string;
	}): void {
		const account = this.session.me()?.id;
		// Only the one who typed it learns of it.
		if (account === undefined || account !== this.account) return;
		this.lostSaves.add({ account, ...lost });
	}
}
