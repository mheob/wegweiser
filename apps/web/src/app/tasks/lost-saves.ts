import { computed, inject, Injectable, signal } from '@angular/core';
import type { ApiErrorCode, MessageKey } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';

/** A change that was refused after its panel had gone. */
interface LostSave {
	/** Whose change it was. */
	readonly account: string;
	readonly name: string;
	readonly field: MessageKey;
	readonly code: ApiErrorCode;
	/** What was typed, so it is not gone; empty for a choice. */
	readonly text: string;
}

/**
 * The changes that a closed task panel could not save. They wait here for the page that comes after
 * the panel: the project, or the page the task was opened from.
 */
@Injectable({ providedIn: 'root' })
class LostSaves {
	private readonly all = signal<readonly LostSave[]>([]);
	private readonly session = inject(SessionStore);

	/** Those of the signed-in person. */
	public readonly own = computed(() => {
		const account = this.session.me()?.id;
		return this.all().filter((entry) => entry.account === account);
	});

	public add(entry: LostSave): void {
		this.all.update((all) => [...all, entry]);
	}

	public clear(): void {
		this.all.set([]);
	}

	/** @param entries - What the person has seen. */
	public remove(entries: readonly LostSave[]): void {
		this.all.update((all) => all.filter((entry) => !entries.includes(entry)));
	}
}

export type { LostSave };
export { LostSaves };
