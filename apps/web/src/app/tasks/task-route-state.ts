import { Injectable, signal } from '@angular/core';
import type { ApiErrorCode, MessageKey } from '@wegweiser/shared';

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

/** What a task panel leaves behind for the page around it. Provided by `TaskRoute`. */
@Injectable()
export class TaskRouteState {
	/** The task that is being deleted here: that it is gone is no news. */
	public readonly deleting = signal<string | null>(null);
	public readonly lost = signal<readonly LostSave[]>([]);
	/** The copy that was just made and opened, with the name it has. */
	public readonly copied = signal<{
		/** Who made it. */
		readonly account: string;
		readonly id: string;
		readonly name: string;
	} | null>(null);
}

export type { LostSave };
