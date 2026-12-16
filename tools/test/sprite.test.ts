import { describe, expect, it } from 'vite-plus/test';

import { buildSprite } from '../src/sprite.ts';

const check = {
	name: 'check',
	svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke="currentColor"><path d="M5 12l4 4L19 7"/></svg>',
};

describe(buildSprite, () => {
	it('wraps each icon in a symbol with its viewBox', () => {
		const sprite = buildSprite([check]);

		expect(sprite).toContain('<symbol id="check" viewBox="0 0 24 24">');
		expect(sprite).toContain('<path d="M5 12l4 4L19 7"/>');
	});

	it('keeps currentColor', () => {
		const sprite = buildSprite([check]);

		expect(sprite).toContain('currentColor');
		expect(sprite).not.toContain('stroke="#');
	});

	it('sorts symbols by name', () => {
		const sprite = buildSprite([
			{ name: 'b', svg: check.svg },
			{ name: 'a', svg: check.svg },
		]);

		expect(sprite.indexOf('id="a"')).toBeLessThan(sprite.indexOf('id="b"'));
	});

	it('throws on an svg without viewBox', () => {
		expect(() => buildSprite([{ name: 'check', svg: '<svg><path d="M0 0"/></svg>' }])).toThrow(
			'Icon check has no viewBox',
		);
	});

	it('carries the root styling of a real icon over and maps a fixed color to currentColor', () => {
		const svg =
			'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#222222" stroke-width="1.75" stroke-linecap="round"><path d="m5 12.500 4.500 4.500"></path>\n<path d="M1 1"></path></svg>\n';
		const sprite = buildSprite([{ name: 'real', svg }]);

		expect(sprite).toContain('<symbol id="real" viewBox="0 0 24 24">');
		expect(sprite).toContain(
			'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"',
		);
		expect(sprite).not.toContain('#222222');
		expect(sprite).not.toContain('width="24"');
		expect(sprite).toContain('<path d="M1 1"></path>');
	});

	it('maps fixed colors on child elements to currentColor too', () => {
		const svg =
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#222222"><circle cx="5" cy="12" r="1.5" fill="#222222"></circle></svg>';
		const sprite = buildSprite([{ name: 'more', svg }]);

		expect(sprite).toContain('<circle cx="5" cy="12" r="1.5" fill="currentColor"></circle>');
		expect(sprite).not.toContain('#222222');
	});
});
