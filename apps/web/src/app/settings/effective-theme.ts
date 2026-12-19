import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';

import { SettingsStore } from '#/settings/settings-store';

/** Tells whether the page shows the dark theme: the picked theme, or the device while on system. */
@Injectable({ providedIn: 'root' })
export class EffectiveTheme {
	private readonly settings = inject(SettingsStore);
	private readonly systemDark = signal(false);

	/** `true` for the dark theme, whether picked or followed from the device. */
	public readonly dark = computed(() => {
		const theme = this.settings.theme();
		return theme === 'dark' || (theme === 'system' && this.systemDark());
	});

	public constructor() {
		const query = matchMedia('(prefers-color-scheme: dark)');
		this.systemDark.set(query.matches);
		const follow = (): void => {
			this.systemDark.set(query.matches);
		};
		query.addEventListener('change', follow);
		inject(DestroyRef).onDestroy(() => {
			query.removeEventListener('change', follow);
		});
	}
}
