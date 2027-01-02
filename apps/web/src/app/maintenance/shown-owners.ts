/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import type { MaintenanceDetail } from '@wegweiser/shared';

import type { FileOwner } from '#/files/file-owner';

/**
 * @param entry - An entry; null when it does not exist any more.
 * @returns What shows files on its page: the dates that were done, and the confirmations of weeks.
 */
function ownersOf(entry: MaintenanceDetail | null): FileOwner[] {
	if (entry === null) return [];
	return [
		...entry.dates
			.filter(({ state }) => state === 'done')
			.map(({ id }) => ({ id, kind: 'maintenance' as const })),
		...entry.confirmations.map(({ id }) => ({ id, kind: 'confirmation' as const })),
	];
}

/**
 * Notes which owners of files a page has shown. One that is gone takes the list of its files along,
 * with what failed in it.
 */
class ShownOwners {
	private key = '';
	private shown: readonly FileOwner[] = [];

	/**
	 * @param key - What the page shows, the account included.
	 * @param entry - The entry as loaded now; null when it does not exist any more.
	 * @returns The owners that were there before and are not now.
	 */
	public update(key: string, entry: MaintenanceDetail | null): FileOwner[] {
		const before = key === this.key ? this.shown : [];
		this.key = key;
		this.shown = ownersOf(entry);
		const now = new Set(this.shown.map(({ id }) => id));
		return before.filter(({ id }) => !now.has(id));
	}

	/**
	 * Notes a change made here: what it took away is no news.
	 *
	 * @param before - The entry before it.
	 * @param after - The entry after it.
	 * @returns The owners it took away.
	 */
	public takenBack(before: MaintenanceDetail, after: MaintenanceDetail): FileOwner[] {
		const left = new Set(ownersOf(after).map(({ id }) => id));
		const gone = ownersOf(before).filter(({ id }) => !left.has(id));
		this.shown = this.shown.filter(({ id }) => gone.every((owner) => owner.id !== id));
		return gone;
	}
}

export { ShownOwners };
