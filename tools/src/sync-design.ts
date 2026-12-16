import { access, copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildSprite } from './sprite.ts';

const LOGOS = [
	'WEG-THS-Logo-vektor-hell.svg',
	'WEG-THS-Logo-vektor-dunkel.svg',
	'WEGweiser-App-Icon-hell.svg',
	'WEGweiser-App-Icon-dunkel.svg',
];

async function listFiles(directory: string, extension: string): Promise<string[]> {
	const entries = await readdir(directory);
	return entries.filter((entry) => entry.endsWith(extension)).toSorted();
}

// A file to copy: its path in the design source and its path in the web app.
type Copy = readonly [from: string, to: string];

async function copyFileInto(from: string, to: string): Promise<void> {
	await mkdir(path.dirname(to), { recursive: true });
	await copyFile(from, to);
}

async function readIcons(sourceDir: string): Promise<{ name: string; svg: string }[]> {
	const iconsDir = path.join(sourceDir, 'assets/Icons');
	const files = await listFiles(iconsDir, '.svg');

	return Promise.all(
		files.map(async (file) => ({
			name: path.basename(file, '.svg'),
			svg: await readFile(path.join(iconsDir, file), 'utf8'),
		})),
	);
}

// Copies the design system files from `sourceDir` (the `design/` folder) into the web app and builds
// the icon sprite. Returns the written paths, relative to `webDir`.
export async function syncDesign(sourceDir: string, webDir: string): Promise<string[]> {
	try {
		await access(sourceDir);
	} catch {
		throw new Error(`Design source not found: ${sourceDir}`);
	}

	const fonts = await listFiles(path.join(sourceDir, 'fonts'), '.woff2');
	const copies: Copy[] = [
		['tokens.css', 'src/design/tokens.css'],
		['components/bundle.css', 'src/design/bundle.css'],
		...fonts.map((font): Copy => [`fonts/${font}`, `src/design/fonts/${font}`]),
		...LOGOS.map((logo): Copy => [`assets/Logo/${logo}`, `public/logos/${logo}`]),
	];
	await Promise.all(
		copies.map(async ([from, to]) =>
			copyFileInto(path.join(sourceDir, from), path.join(webDir, to)),
		),
	);

	await mkdir(path.join(webDir, 'public'), { recursive: true });
	await writeFile(path.join(webDir, 'public/icons.svg'), buildSprite(await readIcons(sourceDir)));

	return [...copies.map(([, to]) => to), 'public/icons.svg'];
}

if (import.meta.main) {
	// The defaults are anchored to the repository root, so the script runs from any folder. A source
	// given on the command line resolves against the current folder.
	const root = fileURLToPath(new URL('../../', import.meta.url));
	const argument = process.argv[2];
	const sourceDir = argument === undefined ? path.join(root, 'design') : path.resolve(argument);
	const written = await syncDesign(sourceDir, path.join(root, 'apps/web'));
	console.log(`Synced ${written.length} files from ${sourceDir} to apps/web.`);
}
