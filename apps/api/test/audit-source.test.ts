import { glob, readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

const SOURCE_DIR = path.resolve(import.meta.dirname, '../src');

// The history is written through `appendAudit` and never changed. The database enforces it; these
// tests say so before a change gets that far.

/**
 * @param pattern - What to look for.
 * @returns The files below `src/` that match, sorted.
 */
async function filesMatching(pattern: Readonly<RegExp>): Promise<string[]> {
	const matches: string[] = [];
	for await (const file of glob('**/*.ts', { cwd: SOURCE_DIR })) {
		if (pattern.test(await readFile(path.join(SOURCE_DIR, file), 'utf8'))) matches.push(file);
	}
	return matches.toSorted((a, b) => a.localeCompare(b));
}

describe('the source of the history', () => {
	it('only the history module touches the table', async () => {
		// `db/schema.ts` re-exports the whole table module, so the name does not appear there.
		await expect(filesMatching(/\bauditEntries\b/u)).resolves.toStrictEqual([
			'db/audit-tables.ts',
			'db/audit.ts',
		]);
	});

	it('no code changes the history', async () => {
		await expect(filesMatching(/\b(?:update|delete)\(\s*auditEntries\b/u)).resolves.toStrictEqual(
			[],
		);
		await expect(
			filesMatching(/\b(?:update|delete\s+from|truncate(?:\s+table)?)\s+"?audit_entries\b/iu),
		).resolves.toStrictEqual([]);
	});
});
