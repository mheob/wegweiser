import type { Locale } from '@wegweiser/shared';

/**
 * A `LocaleApi` for the stories of a page: the server always accepts the language, and `saved`
 * lists the languages it was asked to keep.
 */
export class StubLocaleApi {
	public readonly saved: Locale[] = [];

	public async save(locale: Locale): Promise<boolean> {
		await Promise.resolve();
		this.saved.push(locale);
		return true;
	}
}
