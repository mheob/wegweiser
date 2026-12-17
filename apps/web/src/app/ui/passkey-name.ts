import { formatBerlinDate } from '@wegweiser/shared';

/**
 * The name a new passkey gets: the day it was made, so a person can tell several apart in the list.
 *
 * @param now - The current time.
 * @returns For example `Passkey vom 16.12.2026`.
 */
export function passkeyName(now: Readonly<Date>): string {
	return `Passkey vom ${formatBerlinDate(now)}`;
}
