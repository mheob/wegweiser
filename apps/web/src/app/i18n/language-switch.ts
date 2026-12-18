import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	output,
	signal,
} from '@angular/core';
import type { Locale, MessageKey } from '@wegweiser/shared';

import { I18n } from '#/i18n/i18n';
import { LanguageChoice } from '#/i18n/language-choice';
import { LanguageFieldset } from '#/i18n/language-fieldset';
import { TPipe } from '#/i18n/t-pipe';

/**
 * The language choice of a page: the radios of `LanguageFieldset`, wired to `LanguageChoice`, and a
 * text when a choice did not work. Signed in, the choice is saved on the server; signed out (the
 * sign-in and invitation pages), it stays on this device and nothing is sent. It renders nothing
 * while only one language is offered.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [LanguageFieldset, TPipe],
	selector: 'app-language-switch',
	templateUrl: './language-switch.html',
})
export class LanguageSwitch {
	/** The language the person picked, once it is shown: only a pick that worked, never a default. */
	public readonly chosen = output<Locale>();

	protected readonly i18n = inject(I18n);
	private readonly languageChoice = inject(LanguageChoice);

	/** Whether the last choice failed: nothing changed. */
	private readonly failed = signal(false);
	/** The language the server holds although its file could not be loaded; `null` otherwise. */
	private readonly notShown = signal<Locale | null>(null);

	/**
	 * The text of the problem with the last choice, or `null`. A language that is saved but could not
	 * be loaded is a problem only while the page does not show it: the session reload after the
	 * choice tries again, and the text goes away once it works.
	 */
	protected readonly problem = computed<MessageKey | null>(() => {
		if (this.failed()) return 'settings.language.failed';
		const notShown = this.notShown();
		return notShown !== null && notShown !== this.i18n.locale()
			? 'settings.language.notShown'
			: null;
	});

	/**
	 * @param locale - The language the person picked.
	 */
	protected async choose(locale: Locale): Promise<void> {
		const result = await this.languageChoice.choose(locale);
		this.failed.set(result === 'failed');
		this.notShown.set(result === 'saved-not-shown' ? locale : null);
		if (result === 'applied') this.chosen.emit(locale);
	}
}
