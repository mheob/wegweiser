import { createTranslator, loadMessages, type Locale, type Translator } from '@wegweiser/shared';

/**
 * A message loader for specs that switch the language. It loads the real catalog but leaves the
 * cache of the shared package alone, so a language one spec loaded is not "ready" in the next spec
 * of the same worker (`i18n-boot.spec.ts` depends on English not being loaded).
 *
 * @param locale - The language to load.
 * @returns Its translator.
 */
export async function uncachedLoader(locale: Locale): Promise<Translator> {
	return createTranslator(locale, await loadMessages(locale));
}
