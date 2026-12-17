/** A `Router` for the page stories: navigating goes nowhere. */
export class StubRouter {
	public async navigateByUrl(): Promise<boolean> {
		await Promise.resolve();
		return true;
	}
}
