import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { createDb } from '../src/db/client.js';
import { createTestApp, type TestApp } from './support/test-app.js';

// Nothing listens there; creating the pool opens no connection.
const DATABASE_URL = 'postgres://u:secret@127.0.0.1:1/d';

describe(createDb, () => {
	let app: TestApp | undefined;

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('logs a failed idle connection instead of crashing', async () => {
		const logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {
			// The pool logs the error; the spy keeps the test output clean.
		});
		const db = createDb(DATABASE_URL);

		expect(() =>
			db.$client.emit('error', new Error('Connection terminated unexpectedly')),
		).not.toThrow();
		expect(logError).toHaveBeenCalledOnce();
		expect(logError.mock.calls[0]?.[0]).toContain('Connection terminated unexpectedly');
		expect(JSON.stringify(logError.mock.calls)).not.toContain('secret');

		await db.$client.end();
	});

	it('ends the pool when the app closes', async () => {
		const db = createDb(DATABASE_URL);
		app = await createTestApp({ db });
		await app.close();
		app = undefined;

		expect(db.$client.ended).toBe(true);
	});
});
