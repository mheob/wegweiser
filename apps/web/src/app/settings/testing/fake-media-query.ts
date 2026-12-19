/** A fake `MediaQueryList` for `(prefers-color-scheme: dark)` that tests can fire. */
export class FakeMediaQuery extends EventTarget {
	public matches: boolean;

	public constructor(matches: boolean) {
		super();
		this.matches = matches;
	}

	/**
	 * Changes the match and fires `change`, like the browser does.
	 *
	 * @param matches - The new match.
	 */
	public fire(matches: boolean): void {
		this.matches = matches;
		this.dispatchEvent(new Event('change'));
	}
}
