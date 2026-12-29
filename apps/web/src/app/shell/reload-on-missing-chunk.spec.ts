/* oxlint-disable typescript/prefer-readonly-parameter-types -- test values are mutable */
import { NavigationError } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vite-plus/test';

import { MemoryStorage } from '#/settings/testing/memory-storage';
import { openAgain, reloadOnMissingChunk } from '#/shell/reload-on-missing-chunk';

/** What the browsers say when the file of a dynamic import cannot be loaded. */
const MISSING_CHUNK = [
	'Failed to fetch dynamically imported module: https://app.example/chunk-AB12.js',
	'error loading dynamically imported module: https://app.example/chunk-AB12.js',
	'Importing a module script failed.',
	"'text/html' is not a valid JavaScript MIME type.",
];

const ONLINE = { onLine: true };

function failed(url: string, message = MISSING_CHUNK[0]): NavigationError {
	return new NavigationError(1, url, new TypeError(message));
}

describe(reloadOnMissingChunk, () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: new Date('2026-01-01T12:00:00Z') });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it.each(MISSING_CHUNK)('reloads the target address for "%s"', (message) => {
		const reload = vi.fn<(url: string) => void>();

		reloadOnMissingChunk(failed('/personen', message), reload, {
			network: ONLINE,
			storage: new MemoryStorage(),
		});

		expect(reload.mock.calls).toStrictEqual([['/personen']]);
	});

	it('does not reload the same address again within one minute', () => {
		const reload = vi.fn<(url: string) => void>();
		const storage = new MemoryStorage();

		reloadOnMissingChunk(failed('/personen'), reload, { network: ONLINE, storage });
		vi.advanceTimersByTime(59_000);
		reloadOnMissingChunk(failed('/personen'), reload, { network: ONLINE, storage });

		expect(reload).toHaveBeenCalledOnce();
	});

	it('reloads the same address again after a minute, and another address at once', () => {
		const reload = vi.fn<(url: string) => void>();
		const storage = new MemoryStorage();

		reloadOnMissingChunk(failed('/personen'), reload, { network: ONLINE, storage });
		reloadOnMissingChunk(failed('/projekte'), reload, { network: ONLINE, storage });
		vi.advanceTimersByTime(60_000);
		reloadOnMissingChunk(failed('/personen'), reload, { network: ONLINE, storage });

		expect(reload.mock.calls).toStrictEqual([['/personen'], ['/projekte'], ['/personen']]);
	});

	it.each([
		new Error('No permission'),
		new TypeError('Cannot read properties of undefined'),
		'Failed',
		undefined,
	])('does not reload for another navigation error: %s', (cause) => {
		const reload = vi.fn<(url: string) => void>();

		reloadOnMissingChunk(new NavigationError(1, '/personen', cause), reload, {
			network: ONLINE,
			storage: new MemoryStorage(),
		});

		expect(reload).not.toHaveBeenCalled();
	});

	it('does not reload without a storage that could stop a second reload', () => {
		const reload = vi.fn<(url: string) => void>();
		const full = new MemoryStorage();
		vi.spyOn(full, 'setItem').mockImplementation(() => {
			throw new Error('QuotaExceededError');
		});

		reloadOnMissingChunk(failed('/personen'), reload, { network: ONLINE, storage: null });
		reloadOnMissingChunk(failed('/personen'), reload, { network: ONLINE, storage: full });

		expect(reload).not.toHaveBeenCalled();
	});

	it('does not reload when the note of the last reload cannot be read', () => {
		const reload = vi.fn<(url: string) => void>();
		const blocked = new MemoryStorage();
		vi.spyOn(blocked, 'getItem').mockImplementation(() => {
			throw new Error('SecurityError');
		});

		reloadOnMissingChunk(failed('/personen'), reload, { network: ONLINE, storage: blocked });

		expect(reload).not.toHaveBeenCalled();
	});

	// A new document would only show the browser's error page instead of the running app.
	it('does not reload while offline, and does so once back online', () => {
		const reload = vi.fn<(url: string) => void>();
		const storage = new MemoryStorage();

		reloadOnMissingChunk(failed('/personen'), reload, { network: { onLine: false }, storage });

		expect(reload).not.toHaveBeenCalled();

		reloadOnMissingChunk(failed('/personen'), reload, { network: ONLINE, storage });

		expect(reload).toHaveBeenCalledOnce();
	});
});

/**
 * @param href - What the address bar shows.
 * @returns An address bar that only records what it is asked to do.
 */
function address(href: string): {
	readonly assign: Mock<(url: string) => void>;
	readonly href: string;
	readonly reload: Mock<() => void>;
} {
	return { assign: vi.fn<(url: string) => void>(), href, reload: vi.fn<() => void>() };
}

describe(openAgain, () => {
	it('loads another address', () => {
		const location = address('https://app.example/hilfe');

		openAgain('/hilfe/begriffe#beirat', location);

		expect(location.assign.mock.calls).toStrictEqual([['/hilfe/begriffe#beirat']]);
		expect(location.reload).not.toHaveBeenCalled();
	});

	// Assigning the current address with a fragment only scrolls, so it must reload.
	it('reloads when the address bar already shows the target', () => {
		const location = address('https://app.example/hilfe/begriffe#beirat');

		openAgain('/hilfe/begriffe#beirat', location);

		expect(location.reload).toHaveBeenCalledOnce();
		expect(location.assign).not.toHaveBeenCalled();
	});
});
