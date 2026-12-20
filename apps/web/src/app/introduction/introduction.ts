import { computed, inject, Injectable, signal } from '@angular/core';
import { INTRODUCTION_VERSION, introductionSteps } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { IntroductionApi } from '#/introduction/introduction-api';

/**
 * When the welcome dialog is shown: once to a person who has not finished or skipped the current
 * introduction, and whenever the help overview opens it again. Closing the first showing records the
 * version on the server; closing a repeat showing records nothing.
 */
@Injectable({ providedIn: 'root' })
export class Introduction {
	private readonly api = inject(IntroductionApi);
	private readonly session = inject(SessionStore);

	/** The person who opened the dialog again from the help overview. */
	private readonly reopenedFor = signal<string | null>(null);
	/** The person whose dialog was closed in this visit, so a failed recording does not bring it back. */
	private readonly closedFor = signal<string | null>(null);
	private closing: Promise<void> | null = null;

	/** Whether the person has an introduction they have not finished or skipped. */
	private readonly unseen = computed(() => {
		const me = this.session.me();
		return (
			me !== null &&
			me.setupComplete &&
			me.introductionVersion < INTRODUCTION_VERSION &&
			this.closedFor() !== me.id
		);
	});

	public readonly visible = computed(() => {
		const me = this.session.me();
		return me !== null && (this.reopenedFor() === me.id || this.unseen());
	});
	/** The steps of the person: the ones their permissions allow. */
	public readonly steps = computed(() => introductionSteps(this.session.me()?.permissions ?? []));

	/** Opens the dialog again, for a person who may have seen it. */
	public reopen(): void {
		this.reopenedFor.set(this.session.me()?.id ?? null);
	}

	/**
	 * Closes the dialog. After the first showing it records the version; when that fails, the dialog
	 * still closes for this visit and the person sees it again next time. Calls made while a close
	 * runs share it.
	 *
	 * @returns When the dialog is closed and, after the first showing, the answer is in the session.
	 */
	public async close(): Promise<void> {
		this.closing ??= this.finish();
		try {
			await this.closing;
		} finally {
			this.closing = null;
		}
	}

	private async finish(): Promise<void> {
		const me = this.session.me();
		if (me === null) return;
		const wasUnseen = this.unseen();
		this.reopenedFor.set(null);
		if (!wasUnseen) return;
		this.closedFor.set(me.id);
		if (await this.api.record()) await this.session.refresh();
	}
}
