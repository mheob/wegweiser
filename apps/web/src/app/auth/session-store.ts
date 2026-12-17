import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { AppPermission, FormOfAddress, MeResponse } from '@wegweiser/shared';
import { API_PATHS, meResponseSchema } from '@wegweiser/shared';
import { firstValueFrom } from 'rxjs';

import { AuthActions } from '#/auth/auth-actions';

export type SessionStatus = 'loading' | 'signed-in' | 'signed-out';

/**
 * Who is signed in. It loads the person from `/api/me`; the guards, the shell and the pages read it.
 * Every failure of that request (401, network, a body that does not match the schema) leaves the store
 * signed out: the person never sees half-loaded state.
 */
@Injectable({ providedIn: 'root' })
export class SessionStore {
	private readonly actions = inject(AuthActions);
	private readonly http = inject(HttpClient);
	private readonly router = inject(Router);

	private readonly meState = signal<MeResponse | null>(null);
	private readonly statusState = signal<SessionStatus>('loading');
	private pending: Promise<void> | null = null;

	public readonly me = this.meState.asReadonly();
	public readonly status = this.statusState.asReadonly();
	/** "Sie" while signed out: texts before the sign-in avoid the address, and "Sie" is the safe one. */
	public readonly address = computed<FormOfAddress>(() => this.meState()?.formOfAddress ?? 'Sie');

	public can(permission: AppPermission): boolean {
		return this.meState()?.permissions.includes(permission) ?? false;
	}

	/**
	 * Loads the person again. Calls made while a load runs share it.
	 *
	 * @returns When the store holds the answer.
	 */
	public async refresh(): Promise<void> {
		this.pending ??= this.load();
		try {
			await this.pending;
		} finally {
			this.pending = null;
		}
	}

	/** Forgets the person without a request, for a 401 on any call. */
	public clear(): void {
		this.meState.set(null);
		this.statusState.set('signed-out');
	}

	public async signOut(): Promise<void> {
		await this.actions.signOut();
		// Ask the server: when the sign-out failed, the session is still valid and the next reload would
		// sign the person back in, so they stay in the app instead of seeing a signed-out page.
		await this.refresh();
		if (this.statusState() === 'signed-out') await this.router.navigateByUrl('/anmelden');
	}

	private async load(): Promise<void> {
		try {
			const body = await firstValueFrom(this.http.get(API_PATHS.me));
			this.meState.set(meResponseSchema.parse(body));
			this.statusState.set('signed-in');
		} catch {
			this.clear();
		}
	}
}
