import { DOCUMENT } from '@angular/common';
import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import {
	DEFAULT_LOCALE,
	type FormOfAddress,
	getTranslator,
	germanTranslator,
	type Locale,
	type MessageKey,
	type MessageParams,
	peekTranslator,
	pickLocale,
	type Translator,
} from '@wegweiser/shared';
import { firstValueFrom, from, race, timer } from 'rxjs';

import { SettingsStore } from '#/settings/settings-store';

/** Loads the translator of a language. Tests replace it to delay or fail a load. */
const MESSAGE_LOADER = new InjectionToken<(locale: Locale) => Promise<Translator>>(
	'MESSAGE_LOADER',
	{ factory: () => getTranslator, providedIn: 'root' },
);

const DEFAULT_INIT_TIMEOUT_MS = 3000;

/**
 * How long the start of the app waits for the language it starts in (the stored one, else the
 * browser's), in milliseconds. A slower file does not hold the first paint back: the app starts in German and switches when the file arrives.
 */
const INIT_TIMEOUT_MS = new InjectionToken<number>('INIT_TIMEOUT_MS', {
	factory: () => DEFAULT_INIT_TIMEOUT_MS,
	providedIn: 'root',
});

/** The language of the app and the texts in it. */
@Injectable({ providedIn: 'root' })
class I18n {
	private readonly document = inject(DOCUMENT);
	private readonly initTimeout = inject(INIT_TIMEOUT_MS);
	private readonly loader = inject(MESSAGE_LOADER);
	private readonly settings = inject(SettingsStore);
	private readonly formSignal = signal<FormOfAddress>('Sie');
	private readonly localeSignal = signal<Locale>(DEFAULT_LOCALE);
	private readonly translatorSignal = signal<Translator>(germanTranslator);
	/** Counts the calls of `use`; a load that is no longer the newest one must not apply. */
	private latestUse = 0;

	/** The language of the translator in use. */
	public readonly locale = this.localeSignal.asReadonly();

	public constructor() {
		// A language that is loaded already applies at once; otherwise German until `init` is done.
		// Either way `<html lang>` is set to the language shown, whatever the boot script left there.
		const initial = this.settings.language() ?? DEFAULT_LOCALE;
		const ready = peekTranslator(initial);
		if (ready) this.apply(initial, ready);
		else this.apply(DEFAULT_LOCALE, germanTranslator);
	}

	/**
	 * Translates a message. It reads signals, so a template or computed that calls it updates when
	 * the language or the form of address changes.
	 *
	 * @param key - The message key.
	 * @param params - The values of the message; `form` defaults to the current form of address.
	 * @returns The text.
	 */
	public translate(key: MessageKey, params?: MessageParams): string {
		const translator = this.translatorSignal();
		const form = this.formSignal();
		return translator(key, params?.['form'] === undefined ? { form, ...params } : params);
	}

	/**
	 * Sets how people are addressed: `du` for the board, `Sie` for everyone else.
	 *
	 * @param form - The form of address.
	 */
	public setForm(form: FormOfAddress): void {
		this.formSignal.set(form);
	}

	/**
	 * Switches the language. A later call supersedes an earlier one that is still loading.
	 *
	 * @param locale - The language to switch to.
	 * @returns `true` when the language applies; `false` when a later call superseded this one or
	 *   the language file could not be loaded (the current language stays).
	 */
	public async use(locale: Locale): Promise<boolean> {
		const ticket = ++this.latestUse;
		const translator = await this.loader(locale).catch(() => null);
		if (translator === null || ticket !== this.latestUse) return false;
		this.apply(locale, translator);
		return true;
	}

	/**
	 * Picks the stored language, else the browser's among the offered ones, and loads it. Waits for
	 * the file at most `INIT_TIMEOUT_MS`; a file that is later still applies when it arrives, unless
	 * a newer `use` came first. A file that fails to load leaves German, as `use` does.
	 */
	public async init(): Promise<void> {
		// `timer` stops with the race, so no timer outlives the start of the app.
		const loading = this.use(this.settings.language() ?? pickLocale(navigator.languages));
		await firstValueFrom(race(from(loading), timer(this.initTimeout)));
	}

	/**
	 * @param locale - The language of the translator.
	 * @param translator - The translator to use from now on.
	 */
	private apply(locale: Locale, translator: Translator): void {
		this.translatorSignal.set(translator);
		this.localeSignal.set(locale);
		this.document.documentElement.lang = locale;
	}
}

export { I18n, INIT_TIMEOUT_MS, MESSAGE_LOADER };
