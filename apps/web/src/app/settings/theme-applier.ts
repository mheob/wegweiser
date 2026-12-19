import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable } from '@angular/core';

import { EffectiveTheme } from '#/settings/effective-theme';
import { SettingsStore } from '#/settings/settings-store';

/** Writes the theme and the text size onto `<html>`, as `src/index.html` does before the start. */
@Injectable({ providedIn: 'root' })
export class ThemeApplier {
	private readonly root = inject(DOCUMENT).documentElement;
	private readonly settings = inject(SettingsStore);
	private readonly effectiveTheme = inject(EffectiveTheme);

	public constructor() {
		effect(() => {
			this.root.dataset['theme'] = this.effectiveTheme.dark() ? 'dark' : 'light';

			if (this.settings.textSize() === 'large') this.root.dataset['textsize'] = 'large';
			else delete this.root.dataset['textsize'];
		});
	}
}
