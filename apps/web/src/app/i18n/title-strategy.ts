import { inject, Injectable, effect, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { type RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { isMessageKey } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';

/**
 * Sets the page title from the `title` of the route, which is a message key, in the current language.
 * It sets the title again when the language changes. A route without a title leaves the title as it
 * is. A text that is no key shows as it is: a defensive fallback, since `app.routes.spec.ts`
 * requires every route title to be a key.
 */
@Injectable({ providedIn: 'root' })
class I18nTitleStrategy extends TitleStrategy {
	private readonly i18n = inject(I18n);
	private readonly title = inject(Title);
	private readonly text = signal<string | null>(null);

	public constructor() {
		super();
		effect(() => {
			const text = this.text();
			if (text === null) return;
			this.title.setTitle(isMessageKey(text) ? this.i18n.translate(text) : text);
		});
	}

	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Angular's type
	public override updateTitle(snapshot: RouterStateSnapshot): void {
		const text = this.buildTitle(snapshot);
		if (text !== undefined) this.text.set(text);
	}
}

export { I18nTitleStrategy };
