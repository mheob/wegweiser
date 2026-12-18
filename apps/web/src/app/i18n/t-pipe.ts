import { inject, Pipe, type PipeTransform } from '@angular/core';
import type { MessageKey, MessageParams } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';

/**
 * Translates a message key in a template: `{{ 'roles.board' | t }}`. The key is typed, so a wrong
 * key fails `ng build`. It is impure so the text follows a language switch; the work is a cached
 * lookup.
 */
@Pipe({ name: 't', pure: false })
class TPipe implements PipeTransform {
	private readonly i18n = inject(I18n);

	public transform(key: MessageKey, params?: MessageParams): string {
		return this.i18n.translate(key, params);
	}
}

export { TPipe };
