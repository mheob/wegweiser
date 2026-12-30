import { inject, Injectable, signal } from '@angular/core';

import { PendingWork } from '#/auth/pending-work';
import { SessionStore } from '#/auth/session-store';

/** The sign-out a person chooses. It asks first while something is on its way; the shell shows it. */
@Injectable({ providedIn: 'root' })
export class SignOut {
	private readonly pending = inject(PendingWork);
	private readonly session = inject(SessionStore);
	private readonly question = signal(false);

	public readonly asking = this.question.asReadonly();

	public async request(): Promise<void> {
		if (this.pending.any()) this.question.set(true);
		else await this.session.signOut();
	}

	public async confirm(): Promise<void> {
		this.question.set(false);
		await this.session.signOut();
	}

	public dismiss(): void {
		this.question.set(false);
	}
}
