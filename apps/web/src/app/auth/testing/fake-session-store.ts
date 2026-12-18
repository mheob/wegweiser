import { computed, signal } from '@angular/core';
import type { AppPermission, FormOfAddress, MeResponse } from '@wegweiser/shared';

import type { SessionStatus } from '#/auth/session-store';
import { SessionStore } from '#/auth/session-store';

/**
 * A `SessionStore` stand-in for a story or a spec: it holds a person (or nobody) without a request.
 * A spec changes the person with `set` and counts the reloads in `refreshes`; `signOut` does
 * nothing.
 */
export class FakeSession {
	/** How often `refresh` was called. */
	public refreshes = 0;
	/** Called by every `refresh`, to record the order of calls in a spec. */
	public onRefresh: (() => void) | null = null;

	private readonly person = signal<MeResponse | null>(null);

	public readonly me = this.person.asReadonly();
	public readonly address = computed<FormOfAddress>(() => this.person()?.formOfAddress ?? 'Sie');
	public readonly status = computed<SessionStatus>(() =>
		this.person() === null ? 'signed-out' : 'signed-in',
	);

	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a story
	public constructor(me: MeResponse | null) {
		this.person.set(me);
	}

	public can(permission: AppPermission): boolean {
		return this.person()?.permissions.includes(permission) ?? false;
	}

	/**
	 * Replaces the person, as a reload from the server would.
	 *
	 * @param me - The signed-in person, or `null` for signed out.
	 */
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a story
	public set(me: MeResponse | null): void {
		this.person.set(me);
	}

	public async refresh(): Promise<void> {
		this.refreshes += 1;
		this.onRefresh?.();
		await Promise.resolve();
	}

	public async signOut(): Promise<void> {
		await Promise.resolve();
	}
}

/**
 * A provider that puts a person (or nobody) into `SessionStore` for a story or a spec, without a
 * request. `refresh` and `signOut` do nothing.
 *
 * @param me - The signed-in person, or `null` for signed out.
 * @returns A provider for `applicationConfig` or `TestBed`.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a story
export function provideFakeSession(me: MeResponse | null): {
	provide: typeof SessionStore;
	useValue: object;
} {
	return { provide: SessionStore, useValue: new FakeSession(me) };
}
