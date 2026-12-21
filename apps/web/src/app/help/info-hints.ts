import { Injectable, signal } from '@angular/core';

/** Which info-i popover is open. Only one is open at a time, so opening one closes the other. */
@Injectable({ providedIn: 'root' })
export class InfoHints {
	public readonly openId = signal<string | null>(null);

	private count = 0;

	/** @returns An id for the popover of a new hint, unique in the app. */
	public newId(): string {
		this.count += 1;
		return `info-hint-${this.count}`;
	}
}
