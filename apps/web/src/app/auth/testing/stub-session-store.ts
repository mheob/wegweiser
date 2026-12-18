import { signal } from '@angular/core';

import type { SessionStatus } from '#/auth/session-store';

/** A `SessionStore` for the page stories: signed out, and refreshing needs no request. */
export class StubSessionStore {
	public readonly status = signal<SessionStatus>('signed-out').asReadonly();

	public async refresh(): Promise<void> {
		await Promise.resolve();
	}
}
