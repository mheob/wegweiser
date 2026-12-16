import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { Resvg } from '@resvg/resvg-js';

// The favicon, the Apple touch icon and the two web app manifest icons.
const ICON_SIZES = { appleTouch: 180, favicon: 32, manifest: 192, manifestLarge: 512 };

// Renders the app icon SVG to `icon-<size>.png` for each size.
export async function renderAppIcons(svg: string, outDir: string): Promise<void> {
	await mkdir(outDir, { recursive: true });
	await Promise.all(
		Object.values(ICON_SIZES).map(async (size) => {
			const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
			await writeFile(path.join(outDir, `icon-${size}.png`), png);
		}),
	);
}

if (import.meta.main) {
	const svg = await readFile('apps/web/public/logos/WEGweiser-App-Icon-hell.svg', 'utf8');
	await renderAppIcons(svg, 'apps/web/public/app-icons');
	console.log('Rendered the app icons to apps/web/public/app-icons.');
}
