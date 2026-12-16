import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { renderAppIcons } from '../src/app-icons.ts';

const SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" rx="112" fill="#840000"/></svg>';
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const SIZES = [32, 180, 192, 512];

describe(renderAppIcons, () => {
	it('renders four PNG sizes', async () => {
		const outDir = await mkdtemp(path.join(tmpdir(), 'wegweiser-icons-'));
		try {
			await renderAppIcons(SVG, outDir);

			await Promise.all(
				SIZES.map(async (size) => {
					const png = await readFile(path.join(outDir, `icon-${size}.png`));

					expect(png.subarray(0, PNG_SIGNATURE.length)).toStrictEqual(PNG_SIGNATURE);
					expect(png.readUInt32BE(16)).toBe(size);
					expect(png.readUInt32BE(20)).toBe(size);
				}),
			);
		} finally {
			await rm(outDir, { force: true, recursive: true });
		}
	});
});
