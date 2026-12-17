import {
	DEFAULT_LOCALE,
	germanTranslator,
	type Locale,
	type MessageKey,
	type MessageParams,
	type Translator,
} from '@wegweiser/shared';

/** The language of the running story and its translator. `preview.ts` sets them before each story. */
let current: { locale: Locale; translator: Translator } = {
	locale: DEFAULT_LOCALE,
	translator: germanTranslator,
};

/**
 * Sets the language the stories run in. Only the Storybook preview calls this, from its loader.
 *
 * @param locale - The language of the story.
 * @param translator - Its translator, already loaded.
 */
export function setStoryLanguage(locale: Locale, translator: Translator): void {
	current = { locale, translator };
}

/** @returns The language of the story that runs now. */
export function storyLanguage(): Locale {
	return current.locale;
}

/**
 * The text of a catalog message in the language of the running story project, for `play` functions
 * that look for a text the page renders from the catalog. Like the app, it addresses people with
 * `Sie` unless the story passes a `form`.
 *
 * @param key - The message key.
 * @param params - The values of the message.
 * @returns The text.
 */
export function t(key: MessageKey, params?: MessageParams): string {
	return current.translator(key, { form: 'Sie', ...params });
}
