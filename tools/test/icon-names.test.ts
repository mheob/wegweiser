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
});
