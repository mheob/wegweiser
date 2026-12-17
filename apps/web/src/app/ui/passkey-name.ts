import { formatBerlinDate } from '@wegweiser/shared';

/**
 * The name the list shows for a passkey: the day it was made, so a person can tell several apart. It
 * stays in the page and is never sent with the registration (`AuthActions.addPasskey`).
 *
 * @param createdAt - When the passkey was made.
 * @returns For example `Passkey vom 16.12.2026`.
 */
export function passkeyName(createdAt: Readonly<Date>): string {
	return `Passkey vom ${formatBerlinDate(createdAt)}`;
}
