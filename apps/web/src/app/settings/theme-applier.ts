import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable } from '@angular/core';

import { EffectiveTheme } from '#/settings/effective-theme';

/** Writes the theme onto `<html>`, as `src/index.html` does before the start. */
@Injectable({ providedIn: 'root' })
export class ThemeApplier {
	private readonly root = inject(DOCUMENT).documentElement;
	private readonly effectiveTheme = inject(EffectiveTheme);

	public constructor() {
		effect(() => {
			this.root.dataset['theme'] = this.effectiveTheme.dark() ? 'dark' : 'light';
		});
	}
}
