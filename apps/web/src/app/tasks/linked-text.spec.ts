import { describe, expect, it } from 'vite-plus/test';

import { linkedText } from '#/tasks/linked-text';

describe(linkedText, () => {
	it('makes https addresses links and leaves the rest and the line breaks', () => {
		expect(
			linkedText('Siehe https://example.org/a?b=1.\n(https://example.org/c) Ende'),
		).toStrictEqual([
			{ link: false, text: 'Siehe ' },
			{ link: true, text: 'https://example.org/a?b=1' },
			{ link: false, text: '.\n(' },
			{ link: true, text: 'https://example.org/c' },
			{ link: false, text: ') Ende' },
		]);
	});

	it('keeps a closing bracket that belongs to the address', () => {
		expect(linkedText('https://example.org/a_(b)')).toStrictEqual([
			{ link: true, text: 'https://example.org/a_(b)' },
		]);
	});

	it.each(['', 'http://example.org', 'ftp://example.org', 'https://'])(
		'links nothing in "%s"',
		(text) => {
			expect(linkedText(text).some(({ link }) => link)).toBe(false);
		},
	);
});
