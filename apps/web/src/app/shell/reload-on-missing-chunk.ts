/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and router types are mutable */
import type { NavigationError } from '@angular/router';

/** How Chrome, Firefox and Safari report a dynamic import whose file cannot be loaded. */
const MISSING_CHUNK =
	/dynamically imported module|Importing a module script failed|not a valid JavaScript MIME type/iu;

/** Within this time one address is reloaded once only. */
const QUIET_MS = 60_000;

/**
 * @param storage - Where the reloads are noted.
 * @param url - The address to reload.
 * @returns Whether this reload was noted and the address was not reloaded just before. Without a
 *   note nothing stops an endless row of reloads, so a failing storage answers `false`.
 */
function noteReload(storage: Storage, url: string): boolean {
	const key = `wg.chunk-reload:${url}`;
	try {
		const last = Number(storage.getItem(key) ?? Number.NEGATIVE_INFINITY);
		if (Date.now() - last < QUIET_MS) return false;
		storage.setItem(key, String(Date.now()));
		return true;
	} catch {
		return false;
	}
}

/**
 * The files of the pages are named by their content, so after a deployment an open tab asks for
 * files that are gone. Loading the target address anew gets the new app. Offline an import fails the
 * same way, and a new document would only replace the running app with the browser's error page.
 *
 * @param error - The failed navigation.
 * @param reload - Loads an address anew.
 * @param browser - What the browser tells and keeps.
 * @param browser.storage - Lasts over the reload; `null` when the browser blocks it.
 * @param browser.network - Whether the browser is offline.
 */
export function reloadOnMissingChunk(
	error: Pick<NavigationError, 'error' | 'url'>,
	reload: (url: string) => void,
	{ network, storage }: { storage: Storage | null; network: Pick<Navigator, 'onLine'> },
): void {
	if (!network.onLine) return;
	const cause: unknown = error.error;
	if (!(cause instanceof Error) || !MISSING_CHUNK.test(cause.message)) return;
	if (storage === null || !noteReload(storage, error.url)) return;
	reload(error.url);
}

/**
 * Loads an address as a new document.
 *
 * @param url - The address inside the app.
 * @param location - The address bar.
 */
export function openAgain(
	url: string,
	location: Pick<Location, 'assign' | 'href' | 'reload'>,
): void {
	// Assigning the address that is shown, fragment included, would only scroll.
	if (new URL(url, location.href).href === location.href) location.reload();
	else location.assign(url);
}

/** @returns `sessionStorage`, or `null` when the browser blocks it. */
export function tabStorage(): Storage | null {
	try {
		return sessionStorage;
	} catch {
		return null;
	}
}
