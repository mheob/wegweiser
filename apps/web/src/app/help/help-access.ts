import { computed, inject, Injectable } from '@angular/core';
import {
	GLOSSARY,
	type GlossaryEntry,
	type Guide,
	GUIDES,
	TOPICS,
	type TopicId,
} from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';

/** The guides of one topic. */
export interface TopicGroup {
	readonly guides: readonly Guide[];
	readonly topic: TopicId;
}

/**
 * What the help area shows to whom. Signed in with a complete setup, a person sees every guide their
 * permissions allow. Everyone else (signed out, or still in the setup) sees the public guides and
 * glossary entries only.
 */
@Injectable({ providedIn: 'root' })
export class HelpAccess {
	private readonly session = inject(SessionStore);

	/** Whether the person is inside the app: signed in and with a complete setup. */
	public readonly member = computed(() => this.session.me()?.setupComplete === true);

	/** The guides the person may open, grouped by topic in the order of `TOPICS`; empty topics are left out. */
	public readonly groups = computed<readonly TopicGroup[]>(() =>
		TOPICS.map((topic) => ({
			guides: GUIDES.filter((guide) => guide.topic === topic && this.canSee(guide)),
			topic,
		})).filter((group) => group.guides.length > 0),
	);

	/** The glossary entries the person may read. */
	public readonly glossary = computed<readonly GlossaryEntry[]>(() =>
		GLOSSARY.filter((entry) => this.member() || entry.public),
	);

	/**
	 * @param guide - A guide.
	 * @returns Whether the person may open it.
	 */
	public canSee(guide: Guide): boolean {
		if (!this.member()) return guide.public;
		return guide.permission === undefined || this.session.can(guide.permission);
	}
}
