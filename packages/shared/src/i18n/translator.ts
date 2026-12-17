import { IntlMessageFormat } from 'intl-messageformat';

import { intlTag } from '#/i18n/format';
import { DEFAULT_LOCALE, type Locale } from '#/i18n/locales';
import { de } from '#/i18n/messages/de/index';

const formatters = new Map<string, IntlMessageFormat>();

/**
 * @param locale - The language the text is written in.
 * @param text - A message in ICU syntax.
 * @returns The formatter for the text, created on first use. It is keyed by text, not by message
 *   key, so a key can never answer with a stale text.
 */
function formatterFor(locale: Locale, text: string): IntlMessageFormat {
	const id = `${locale}\u0000${text}`;
	let formatter = formatters.get(id);
	if (!formatter) {
		formatter = new IntlMessageFormat(text, intlTag(locale));
		formatters.set(id, formatter);
	}
	return formatter;
}

/**
 * @param locale - The language the text is written in.
 * @param text - A message in ICU syntax.
 * @param params - The values of its arguments.
 * @returns The formatted text, or `undefined` when the message is damaged or lacks a value.
 */
function tryFormat(locale: Locale, text: string, params?: MessageParams): string | undefined {
	try {
		const result = formatterFor(locale, text).format<string>(params);
		return Array.isArray(result) ? result.join('') : result;
	} catch {
		return undefined;
	}
}

// A static `import()` per language, so every bundler splits a chunk without a glob. A new language
// must name its loader here: the record is typed by `Locale`.
const LOADERS: Readonly<Record<Locale, () => Messages | Promise<Messages>>> = {
	de: () => de,
	en: async () => {
		const { en } = await import('#/i18n/messages/en/index');
		return en;
	},
};

const translators = new Map<Locale, Translator>();
const pending = new Map<Locale, Promise<Translator>>();

/** Every key of the German catalog, each with its text. */
export type Messages = { readonly [K in keyof typeof de]: string };
export type MessageKey = keyof Messages;

/** The values a message takes. Typed text is a value, so ICU characters in it stay as typed. */
export type MessageParams = Readonly<Record<string, string | number | Readonly<Date>>>;
export type Translator = (key: MessageKey, params?: MessageParams) => string;

/**
 * @param locale - The language of `messages`.
 * @param messages - Its texts by key. Not every key has to be there.
 * @returns A translator that never throws: a key missing from `messages` is answered in German, a
 *   key missing from both returns the key, and a damaged message is answered by the next fallback.
 */
export function createTranslator(
	locale: Locale,
	messages: Readonly<Record<string, string>>,
): Translator {
	const german: Readonly<Record<string, string>> = de;
	return (key, params) => {
		const own = messages[key];
		const text = own === undefined ? undefined : tryFormat(locale, own, params);
		if (text !== undefined) {
			return text;
		}
		const fallback = german[key];
		return (
			(fallback === undefined ? undefined : tryFormat(DEFAULT_LOCALE, fallback, params)) ?? key
		);
	};
}

/**
 * @param value - Anything, for example the `title` of a route.
 * @returns Whether the value is a key of the catalog.
 */
export function isMessageKey(value: unknown): value is MessageKey {
	return typeof value === 'string' && Object.hasOwn(de, value);
}

export const germanTranslator: Translator = createTranslator(DEFAULT_LOCALE, de);

/**
 * @param locale - The language to load.
 * @returns Its catalog. German answers at once, the others by dynamic `import()`.
 */
export async function loadMessages(locale: Locale): Promise<Messages> {
	return LOADERS[locale]();
}

/**
 * @param locale - A language of the app.
 * @returns Its translator if it is loaded already, else `undefined`.
 */
export function peekTranslator(locale: Locale): Translator | undefined {
	return locale === DEFAULT_LOCALE ? germanTranslator : translators.get(locale);
}

/**
 * @param locale - The language to translate into.
 * @returns Its translator, loaded once and cached. German never loads anything. A failed load is
 *   not remembered, so the next call tries again.
 */
export async function getTranslator(locale: Locale): Promise<Translator> {
	const ready = peekTranslator(locale);
	if (ready) {
		return ready;
	}
	const load = async (): Promise<Translator> => {
		try {
			const translator = createTranslator(locale, await loadMessages(locale));
			translators.set(locale, translator);
			return translator;
		} finally {
			pending.delete(locale);
		}
	};
	const loading = pending.get(locale) ?? load();
	pending.set(locale, loading);
	return loading;
}
