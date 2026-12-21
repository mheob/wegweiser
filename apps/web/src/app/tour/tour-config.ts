import { InjectionToken } from '@angular/core';

const DEFAULT_ANCHOR_TIMEOUT_MS = 3000;

/** How long a step waits for its element after a navigation, in milliseconds. */
export const TOUR_ANCHOR_TIMEOUT_MS = new InjectionToken<number>('TOUR_ANCHOR_TIMEOUT_MS', {
	factory: () => DEFAULT_ANCHOR_TIMEOUT_MS,
	providedIn: 'root',
});
