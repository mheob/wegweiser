import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vite-plus/test';

const indexHtml = new URL('../../apps/web/src/index.html', import.meta.url);

describe('index.html', () => {
	// The Content Security Policy allows only scripts from the app's own origin.
	it('has no inline script', async () => {
		const html = await readFile(indexHtml, 'utf8');

		expect(html).not.toMatch(/<script(?=[\s>])(?![^>]*\ssrc=)/u);
	});

	it('loads the theme boot script as a blocking classic script in the head', async () => {
		const html = await readFile(indexHtml, 'utf8');

		expect(html).toMatch(/<head>[\s\S]*<script src="boot-theme\.js"><\/script>[\s\S]*<\/head>/u);
	});
});
