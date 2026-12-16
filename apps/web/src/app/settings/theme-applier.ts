import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, signal } from '@angular/core';

import { SettingsStore } from '#/settings/settings-store';

/** Writes the theme and the text size onto `<html>`, as `src/index.html` does before the start. */
@Injectable({ providedIn: 'root' })
export class ThemeApplier {
	private readonly root = inject(DOCUMENT).documentElement;
	private readonly settings = inject(SettingsStore);
	private readonly systemDark = signal(false);

	public constructor() {
		const query = matchMedia('(prefers-color-scheme: dark)');
		this.systemDark.set(query.matches);
		query.addEventListener('change', () => {
			this.systemDark.set(query.matches);
		});

		effect(() => {
			const theme = this.settings.theme();
			const dark = theme === 'dark' || (theme === 'system' && this.systemDark());
			this.root.dataset['theme'] = dark ? 'dark' : 'light';

			if (this.settings.textSize() === 'large') this.root.dataset['textsize'] = 'large';
			else delete this.root.dataset['textsize'];
		});
	}
}
