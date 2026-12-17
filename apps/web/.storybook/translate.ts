import type { Locale, MessageKey, MessageParams, Translator } from '@wegweiser/shared';

/**
 * The language of the running story and its translator. `preview.ts` sets them before each story;
 * until then there is none, and asking for it throws instead of answering in German.
 */
let current: { locale: Locale; translator: Translator } | null = null;

/**
 * @returns The language state of the running story.
 */
function story(): { locale: Locale; translator: Translator } {
	if (current === null) {
		throw new Error('No story language yet: the preview loader sets it before a story runs');
	}
	return current;
}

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
	return story().locale;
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
	return story().translator(key, { form: 'Sie', ...params });
}
