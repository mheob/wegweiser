import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { ApiErrorCode, MessageKey } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';

/** A change that was refused after its page or panel had gone. */
interface LostSave {
	/** Whose change it was. */
	readonly account: string;
	readonly name: string;
	/** The field as the person saw it named. */
	readonly field: string;
	readonly code: ApiErrorCode;
	/** The person can still see the task, although the code is `not_found`. */
	readonly taskVisible?: boolean;
	/** Why, where the code does not say it. */
	readonly reason?: MessageKey;
	/** Whether "not saved" could be wrong: then only the reason is shown. */
	readonly unclear?: boolean;
	/** What was typed, so it is not gone; empty for a choice. */
	readonly text: string;
}

/**
 * The changes that were refused after their page or task panel had gone. They wait here for the next
 * page that shows them. Until their owner has seen them, leaving the page asks first.
 */
@Injectable({ providedIn: 'root' })
class LostSaves {
	private readonly all = signal<readonly LostSave[]>([]);
	private readonly session = inject(SessionStore);
	/** What was shown to its owner. */
	private readonly seen = new Set<LostSave>();

	/** Those of the signed-in person. */
	public readonly own = computed(() => {
		const account = this.session.me()?.id;
		return this.all().filter((entry) => entry.account === account);
	});

	public constructor() {
		const view = inject(DOCUMENT).defaultView;
		const ask = (event: Readonly<Event>): void => {
			// Of every account: the owner may have signed out meanwhile.
			if (this.all().some((entry) => !this.seen.has(entry))) event.preventDefault();
		};
		view?.addEventListener('beforeunload', ask);
		inject(DestroyRef).onDestroy(() => view?.removeEventListener('beforeunload', ask));
	}

	public add(entry: LostSave): void {
		this.all.update((all) => [...all, entry]);
	}

	/** @param entries - What the page shows now. */
	public see(entries: readonly LostSave[]): void {
		for (const entry of entries) this.seen.add(entry);
	}

	/** Forgets what was shown. The others wait for the page, or the person, that comes next. */
	public removeSeen(): void {
		this.all.update((all) => all.filter((entry) => !this.seen.has(entry)));
		this.seen.clear();
	}
}

export type { LostSave };
export { LostSaves };
