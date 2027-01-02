/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { DestroyRef, inject, signal, type Signal } from '@angular/core';
import { type ApiErrorCode, type MaintenanceInput, richTextToPlainText } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { SessionStore } from '#/auth/session-store';
import { OUTDATED } from '#/maintenance/maintenance-api';
import { type LostSave, LostSaves } from '#/tasks/lost-saves';

/** What a change is called when it is refused after the person left. */
interface Told {
	/** The name of the entry. */
	readonly name: string;
	/** The action as the person saw it named. */
	readonly field: string;
	/** What was typed, so it is not gone. */
	readonly text: string;
}

/**
 * @param code - Why a change was refused.
 * @param account - Who made it.
 * @param told - What they did.
 * @returns What is kept of it for them.
 */
function lostChange(code: ApiErrorCode, account: string, told: Told): LostSave {
	const reason = OUTDATED.has(code) ? 'maintenance.lost.changed' : 'maintenance.lost.failed';
	return { account, code, reason, ...told };
}

/**
 * @param fields - What the form sends.
 * @param fields.name - The name.
 * @param fields.note - The note.
 * @param fields.place - The place.
 * @returns The texts a person typed into it.
 */
function typedText({ name, note, place }: MaintenanceInput): string {
	return [name, place, note === null ? '' : richTextToPlainText(note)].filter(Boolean).join(' · ');
}

/**
 * Runs one change of the page at a time. A refusal that comes after the person left waits in the
 * lost saves. Create it in an injection context of the page.
 */
class EntryRunner {
	private readonly destroyRef = inject(DestroyRef);
	private readonly lostSaves = inject(LostSaves);
	private readonly session = inject(SessionStore);
	private readonly running = signal(false);
	public readonly busy = this.running.asReadonly();

	/** @param key - What the page shows, the account included. */
	public constructor(private readonly key: Signal<string>) {}

	/**
	 * @param change - The change.
	 * @param told - What it is called.
	 * @returns Its answer; null while another one runs, and when the person left the page or it shows
	 *   another entry or account by now.
	 */
	public async run<T>(
		change: () => Promise<ApiResult<T>>,
		told: Told,
	): Promise<ApiResult<T> | null> {
		if (this.running()) return null;
		const key = this.key();
		const account = this.session.me()?.id;
		this.running.set(true);
		const result = await change();
		this.running.set(false);
		if (!this.destroyRef.destroyed && key === this.key()) return result;
		if (!result.ok) this.keep(result.error, account, told);
		return null;
	}

	/**
	 * Keeps what was done. Only the one who made the change learns of it.
	 *
	 * @param code - Why it was refused.
	 * @param account - Who made it.
	 * @param told - What they did.
	 */
	private keep(code: ApiErrorCode, account: string | undefined, told: Told): void {
		if (account === undefined || account !== this.session.me()?.id) return;
		this.lostSaves.add(lostChange(code, account, told));
	}
}

export type { Told };
export { EntryRunner, lostChange, typedText };
