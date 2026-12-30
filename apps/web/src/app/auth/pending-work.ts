import { Injectable } from '@angular/core';

/**
 * What would be cut off by signing out. Pages that load later tell it here, so that the first load
 * does not hold their code.
 */
@Injectable({ providedIn: 'root' })
export class PendingWork {
	private readonly checks: (() => boolean)[] = [];

	/** @param check - Tells whether something is on its way; asked as long as the app lives. */
	public watch(check: () => boolean): void {
		this.checks.push(check);
	}

	public any(): boolean {
		return this.checks.some((check) => check());
	}
}
