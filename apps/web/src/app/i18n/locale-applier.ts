import { computed, effect, inject, Injectable, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import type { Locale } from '@wegweiser/shared';
import { filter, switchMap } from 'rxjs';

import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { SettingsStore } from '#/settings/settings-store';

/**
 * Applies what the session says: the language of the signed-in person and how they are addressed.
 * Signed out, the language of the device stays and the address goes back to `Sie`. It reacts to a
 * change of the person's language only, so the reload after a choice cannot undo a later choice.
 */
@Injectable({ providedIn: 'root' })
class LocaleApplier {
	private readonly i18n = inject(I18n);
	private readonly session = inject(SessionStore);
	private readonly settings = inject(SettingsStore);
	private readonly personLocale = computed(() => this.session.me()?.locale ?? null);

	public constructor() {
		effect(() => {
			const form = this.session.address();
			untracked(() => {
				this.i18n.setForm(form);
			});
		});
		// A load that fails or is superseded leaves the language shown as it is (`I18n.use` handles both).
		toObservable(this.personLocale)
			.pipe(
				filter((locale): locale is Locale => locale !== null),
				switchMap(async (locale) => {
					this.settings.setLanguage(locale);
					return this.i18n.use(locale);
				}),
				takeUntilDestroyed(),
			)
			.subscribe();
	}
}

export { LocaleApplier };
