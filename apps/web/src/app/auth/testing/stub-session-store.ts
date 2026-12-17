/** A `SessionStore` for the page stories: refreshing needs no request. */
export class StubSessionStore {
	public async refresh(): Promise<void> {
		await Promise.resolve();
	}
}
