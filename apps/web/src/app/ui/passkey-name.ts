import { formatBerlinDate, type Locale, type Translator } from '@wegweiser/shared';

/**
 * The name the list shows for a passkey: the day it was made, so a person can tell several apart. It
 * stays in the page and is never sent with the registration (`AuthActions.addPasskey`).
 *
 * @param createdAt - When the passkey was made.
 * @param t - The translator of the language shown.
 * @param locale - The language shown; it decides how the day is written.
 * @returns For example `Passkey vom 16.12.2026`, in English `Passkey from 16 December 2026`.
 */
export function passkeyName(createdAt: Readonly<Date>, t: Translator, locale: Locale): string {
	return t('common.passkeyName', { date: formatBerlinDate(createdAt, locale) });
}
