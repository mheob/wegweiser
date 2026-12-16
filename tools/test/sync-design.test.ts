import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { syncDesign } from '#/sync-design';

interface Fixture {
	readonly root: string;
	readonly sourceDir: string;
	readonly webDir: string;
}

const icon = (d: string): string =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#222222"><path d="${d}"></path></svg>`;

const COPIES: readonly (readonly [string, string])[] = [
	['tokens.css', 'src/design/tokens.css'],
	['components/bundle.css', 'src/design/bundle.css'],
	['fonts/Test.woff2', 'src/design/fonts/Test.woff2'],
	['assets/Logo/WEG-THS-Logo-vektor-hell.svg', 'public/logos/WEG-THS-Logo-vektor-hell.svg'],
	['assets/Logo/WEG-THS-Logo-vektor-dunkel.svg', 'public/logos/WEG-THS-Logo-vektor-dunkel.svg'],
	['assets/Logo/WEGweiser-App-Icon-hell.svg', 'public/logos/WEGweiser-App-Icon-hell.svg'],
	['assets/Logo/WEGweiser-App-Icon-dunkel.svg', 'public/logos/WEGweiser-App-Icon-dunkel.svg'],
];

// Writes `content` as Latin-1, so a string can also hold the bytes of the binary font fixture.
async function put(sourceDir: string, relative: string, content: string): Promise<void> {
	const target = path.join(sourceDir, relative);
	await mkdir(path.dirname(target), { recursive: true });
	await writeFile(target, Buffer.from(content, 'latin1'));
}

// Builds a design source with one file of each kind, runs the test and removes the folder again.
async function withFixture(run: (fixture: Fixture) => Promise<void>): Promise<void> {
	const root = await mkdtemp(path.join(tmpdir(), 'wegweiser-sync-'));
	const sourceDir = path.join(root, 'design');
	try {
		await put(sourceDir, 'tokens.css', ':root { --space-2: 8px; }\n');
		await put(sourceDir, 'components/bundle.css', '.btn { color: var(--text); }\n');
		await put(sourceDir, 'fonts/Test.woff2', '\u0000\u0001\u0002\u00FF\u00FE');
		await put(sourceDir, 'assets/Logo/WEG-THS-Logo-vektor-hell.svg', '<svg id="logo-hell"/>');
		await put(sourceDir, 'assets/Logo/WEG-THS-Logo-vektor-dunkel.svg', '<svg id="logo-dunkel"/>');
		await put(sourceDir, 'assets/Logo/WEGweiser-App-Icon-hell.svg', '<svg id="app-hell"/>');
		await put(sourceDir, 'assets/Logo/WEGweiser-App-Icon-dunkel.svg', '<svg id="app-dunkel"/>');
		await put(sourceDir, 'assets/Icons/check.svg', icon('M5 12l4 4L19 7'));
		await put(sourceDir, 'assets/Icons/calendar.svg', icon('M3 4h18'));
		await put(sourceDir, 'assets/Icons/README.md', '# not an icon\n');

		await run({ root, sourceDir, webDir: path.join(root, 'web') });
	} finally {
		await rm(root, { force: true, recursive: true });
	}
}

describe(syncDesign, () => {
	it('copies tokens, bundle, fonts and logos unchanged', async () => {
		await withFixture(async ({ sourceDir, webDir }) => {
			const written = await syncDesign(sourceDir, webDir);

			await Promise.all(
				COPIES.map(async ([from, to]) => {
					const [actual, expected] = await Promise.all([
						readFile(path.join(webDir, to)),
						readFile(path.join(sourceDir, from)),
					]);

					expect(actual).toStrictEqual(expected);
					expect(written).toContain(to);
				}),
			);
		});
	});

	it('writes the icon sprite', async () => {
		await withFixture(async ({ sourceDir, webDir }) => {
			const written = await syncDesign(sourceDir, webDir);

			const sprite = await readFile(path.join(webDir, 'public/icons.svg'), 'utf8');

			expect(sprite).toContain('id="check"');
			expect(sprite).toContain('id="calendar"');
			expect(sprite).not.toContain('README');
			expect(written).toContain('public/icons.svg');
		});
	});

	it('lists the fonts in alphabetical order, ignoring case', async () => {
		await withFixture(async ({ sourceDir, webDir }) => {
			await put(sourceDir, 'fonts/a.woff2', 'a');
			await put(sourceDir, 'fonts/B.woff2', 'b');

			const written = await syncDesign(sourceDir, webDir);
			const fonts = written.filter((file) => file.startsWith('src/design/fonts/'));

			expect(fonts).toStrictEqual([
				'src/design/fonts/a.woff2',
				'src/design/fonts/B.woff2',
				'src/design/fonts/Test.woff2',
			]);
		});
	});

	// Sorted in English whatever the machine's locale: Swedish, for example, puts `ä` after `z`.
	it('lists the fonts in the same order in every locale', async () => {
		await withFixture(async ({ sourceDir, webDir }) => {
			await put(sourceDir, 'fonts/z.woff2', 'z');
			await put(sourceDir, 'fonts/ä.woff2', 'ä');

			const written = await syncDesign(sourceDir, webDir);
			const fonts = written.filter((file) => file.startsWith('src/design/fonts/'));

			expect(fonts).toStrictEqual([
				'src/design/fonts/ä.woff2',
				'src/design/fonts/Test.woff2',
				'src/design/fonts/z.woff2',
			]);
		});
	});

	it('fails when the source is missing', async () => {
		await withFixture(async ({ root, webDir }) => {
			await expect(syncDesign(path.join(root, 'missing'), webDir)).rejects.toThrow(
				'Design source not found: ',
			);
		});
	});
});
