import { describe, expect, it } from 'vite-plus/test';

import { textToHtml } from '#/mail/text-to-html';

describe(textToHtml, () => {
	it('escapes markup', () => {
		expect(textToHtml(`<b>&"'`, 'de')).toContain('<p>&lt;b&gt;&amp;&quot;&#39;</p>');
	});

	it('keeps paragraphs and lines', () => {
		expect(textToHtml('a\nb\n\nc', 'de')).toBe(
			'<!DOCTYPE html><html lang="de"><body><p>a<br>b</p><p>c</p></body></html>',
		);
	});

	it('marks the language of the mail', () => {
		expect(textToHtml('a', 'en')).toContain('<html lang="en">');
	});
});
