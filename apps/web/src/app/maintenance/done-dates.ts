/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import type { MaintenanceDetail } from '@wegweiser/shared';

/**
 * Notes which dates a page has shown as done, which alone show files. One that is no longer done
 * takes the list of its files along, with what failed in it.
 */
class DoneDates {
	private key = '';
	private readonly shown = new Set<string>();

	/**
	 * @param key - What the page shows, the account included.
	 * @param entry - The entry as loaded now; null when it does not exist any more.
	 * @returns The dates that were done before and are not now.
	 */
	public update(key: string, entry: MaintenanceDetail | null): string[] {
		if (key !== this.key) this.shown.clear();
		this.key = key;
		const done = new Set(
			(entry?.dates ?? []).filter(({ state }) => state === 'done').map(({ id }) => id),
		);
		const gone = [...this.shown].filter((id) => !done.has(id));
		this.shown.clear();
		for (const id of done) this.shown.add(id);
		return gone;
	}

	/** @param dateId - A date that is taken back here: that is no news. */
	public forget(dateId: string): void {
		this.shown.delete(dateId);
	}
}

export { DoneDates };
