import type { ElementRef } from '@angular/core';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	output,
	viewChildren,
} from '@angular/core';
import { LOCALE_NAMES, type Locale } from '@wegweiser/shared';

import { OFFERED_LOCALES_TOKEN } from '#/i18n/offered-locales';
import { TPipe } from '#/i18n/t-pipe';

/**
 * The choice of the language: a radio per offered language, each named in its own language. A
 * language that is shown but not offered (a person who has it stored) is listed too, so the choice
 * never hides the language in use. It renders nothing while there is nothing to choose from.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [TPipe],
	selector: 'app-language-fieldset',
	templateUrl: './language-fieldset.html',
})
export class LanguageFieldset {
	private readonly offered = inject(OFFERED_LOCALES_TOKEN);

	/** The language in use. */
	public readonly value = input.required<Locale>();
	/** The language the person picked; the parent decides whether it applies. */
	public readonly picked = output<Locale>();

	private readonly radios = viewChildren<ElementRef<HTMLInputElement>>('radio');

	protected readonly names = LOCALE_NAMES;
	protected readonly choices = computed<readonly Locale[]>(() => {
		const current = this.value();
		return this.offered.includes(current) ? this.offered : [...this.offered, current];
	});

	/**
	 * Reports a pick and puts the radios back to the language in use. The parent changes `value` when
	 * the pick applies; when it does not (a refused save), the page must not show the pick.
	 *
	 * @param locale - The picked language.
	 */
	protected pick(locale: Locale): void {
		this.picked.emit(locale);
		for (const { nativeElement: radio } of this.radios()) {
			radio.checked = radio.value === this.value();
		}
	}
}
