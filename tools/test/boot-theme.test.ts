import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

import { describe, expect, it } from 'vite-plus/test';

const script = new URL('../../apps/web/public/boot-theme.js', import.meta.url);

interface FakeDocument {
	documentElement: { dataset: { theme?: string }; lang: string };
}

/**
 * Runs the boot script against fakes.
 *
 * @param stored - What `wg.settings` holds, or a function that stands in for blocked storage.
 * @returns The fake document after the script ran.
 */
async function run(stored: string | null | (() => never)): Promise<FakeDocument> {
	const source = await readFile(script, 'utf8');
	const document: FakeDocument = { documentElement: { dataset: {}, lang: 'de' } };
	const localStorage = {
		getItem: (): string | null => (typeof stored === 'function' ? stored() : stored),
	};
	vm.runInNewContext(source, {
		document,
		localStorage,
		matchMedia: () => ({ matches: false }),
	});
	return document;
}

const blocked = (): never => {
	throw new Error('Storage blocked');
};

describe('boot-theme.js', () => {
	it('sets lang from a stored language', async () => {
		const document = await run('{"theme":"dark","language":"en"}');

		expect(document.documentElement.lang).toBe('en');
		expect(document.documentElement.dataset.theme).toBe('dark');
	});

	it('ignores a stored language that is not two letters', async () => {
		for (const language of ['"english"', '"EN"', '"e"', '"en-GB"', '7', 'null']) {
			// oxlint-disable-next-line no-await-in-loop -- each case runs on its own fake document
			const document = await run(`{"language":${language}}`);

			expect(document.documentElement.lang).toBe('de');
		}
	});

	it('does not throw when storage is blocked', async () => {
		const document = await run(blocked);

		expect(document.documentElement.lang).toBe('de');
		expect(document.documentElement.dataset.theme).toBe('light');
	});
});
