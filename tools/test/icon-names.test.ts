import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

// oxlint-disable-next-line no-restricted-imports -- another package: the web app's icon names
import { ICON_NAMES } from '../../apps/web/src/app/ui/icon-names';

// The committed sprite of the web app (`node tools/src/sync-design.ts` writes it).
const spriteUrl = new URL('../../apps/web/public/icons.svg', import.meta.url);

describe('icon names', () => {
	it('every icon name has a symbol in the sprite', async () => {
		const sprite = await readFile(spriteUrl, 'utf8');

		const missing = ICON_NAMES.filter((name) => !sprite.includes(`id="${name}"`));

		expect(missing).toStrictEqual([]);
	});

	it('every symbol in the sprite has an icon name', async () => {
		const sprite = await readFile(spriteUrl, 'utf8');
		const known = new Set<string>(ICON_NAMES);
		const symbols = sprite
			.split('<symbol id="')
			.slice(1)
			.map((rest) => rest.slice(0, rest.indexOf('"')));

		expect(symbols).not.toHaveLength(0);
		expect(symbols.filter((id) => !known.has(id))).toStrictEqual([]);
	});
});
