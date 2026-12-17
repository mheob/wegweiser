import { inspect } from 'node:util';

import { Logger } from '@nestjs/common';
import { vi } from 'vite-plus/test';

/** Stands in for a console or logger method: what it gets is captured, not printed. */
function quiet(): void {
	// Nothing.
}

/**
 * Catches everything the app writes to the console or to Nest's logger from now on, and keeps it out
 * of the test output.
 *
 * @returns A function that returns all of it as text, objects and errors fully expanded, or an empty
 *   string when nothing was written.
 */
export function captureLogs(): () => string {
	const spies = [
		vi.spyOn(console, 'debug').mockImplementation(quiet),
		vi.spyOn(console, 'error').mockImplementation(quiet),
		vi.spyOn(console, 'info').mockImplementation(quiet),
		vi.spyOn(console, 'log').mockImplementation(quiet),
		vi.spyOn(console, 'warn').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'debug').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'error').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'fatal').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'log').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'verbose').mockImplementation(quiet),
		vi.spyOn(Logger.prototype, 'warn').mockImplementation(quiet),
	];
	return () => {
		const calls: unknown[] = [];
		for (const spy of spies) calls.push(...spy.mock.calls);
		if (calls.length === 0) return '';
		return inspect(calls, { depth: 10, maxArrayLength: null, maxStringLength: null });
	};
}
