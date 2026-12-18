import { inject, Injectable } from '@angular/core';
import type { Locale } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { LocaleApi } from '#/i18n/locale-api';
import { SettingsStore } from '#/settings/settings-store';

/**
 * Switches the language on behalf of the person. Signed in, the server holds the language, so it is
 * saved first and nothing changes when that fails. Signed out, it lives on this device only.
 */
@Injectable({ providedIn: 'root' })
class LanguageChoice {
	private readonly api = inject(LocaleApi);
	private readonly i18n = inject(I18n);
	private readonly session = inject(SessionStore);
	private readonly settings = inject(SettingsStore);
	/**
	 * The end of the choices so far. Choices run one after the other, so a late answer of an earlier
	 * one cannot undo a later one.
	 */
	private tail: Promise<boolean> = Promise.resolve(true);

	/**
	 * Chooses a language.
	 *
	 * @param locale - The language to use from now on.
	 * @returns `true` when the language is saved (signed in) and shown. `false` when the save was
	 *   refused, in which case nothing changed, or when the language file could not be loaded.
	 */
	public async choose(locale: Locale): Promise<boolean> {
		const result = this.afterEarlierChoices(locale);
		this.tail = result;
		return result;
	}

	/**
	 * @param locale - The language to use.
	 * @returns See `choose`, once every earlier choice is done.
	 */
	private async afterEarlierChoices(locale: Locale): Promise<boolean> {
		try {
			await this.tail;
		} catch {
			// An earlier choice that threw does not stop this one.
		}
		return this.run(locale);
	}

	/**
	 * @param locale - The language to use.
	 * @returns See `choose`.
	 */
	private async run(locale: Locale): Promise<boolean> {
		if (this.session.status() !== 'signed-in') {
			const applied = await this.i18n.use(locale);
			if (applied) this.settings.setLanguage(locale);
			return applied;
		}
		if (!(await this.api.save(locale))) return false;
		const applied = await this.i18n.use(locale);
		// The server holds the language now, so the copy of this device follows it either way.
		this.settings.setLanguage(locale);
		await this.session.refresh();
		return applied;
	}
}

export { LanguageChoice };
