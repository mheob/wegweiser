import type { LanguageChoiceResult } from '#/i18n/language-choice';

/** A `LanguageChoice` for a story: every choice comes to the same result and changes nothing. */
export class StubLanguageChoice {
	public constructor(private readonly result: LanguageChoiceResult) {}

	public async choose(): Promise<LanguageChoiceResult> {
		await Promise.resolve();
		return this.result;
	}
}
