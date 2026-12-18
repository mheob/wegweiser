/** A `LocaleApi` for the stories of a signed-in page: the server always accepts the language. */
export class StubLocaleApi {
	public async save(): Promise<boolean> {
		await Promise.resolve();
		return true;
	}
}
