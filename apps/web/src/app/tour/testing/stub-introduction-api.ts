/**
 * An `IntroductionApi` for specs and stories: it answers `result` and counts the calls to `record`.
 */
export class StubIntroductionApi {
	public calls = 0;
	public result = true;

	public async record(): Promise<boolean> {
		await Promise.resolve();
		this.calls += 1;
		return this.result;
	}
}
