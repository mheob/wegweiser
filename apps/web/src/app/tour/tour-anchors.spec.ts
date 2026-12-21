import { afterEach, describe, expect, it } from 'vite-plus/test';

import { findAnchor } from '#/tour/tour-anchors';

describe(findAnchor, () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	it('finds a visible element by its anchor name', () => {
		document.body.innerHTML = '<nav data-tour="navigation" id="a"></nav>';

		expect(findAnchor('navigation')?.id).toBe('a');
	});

	it('returns null when no element carries the name', () => {
		document.body.innerHTML = '<nav data-tour="help"></nav>';

		expect(findAnchor('navigation')).toBeNull();
	});

	it('skips a hidden element and returns its visible twin', () => {
		document.body.innerHTML = `
			<div style="display: none"><nav data-tour="navigation" id="sidebar"></nav></div>
			<nav data-tour="navigation" id="tabbar"></nav>`;

		expect(findAnchor('navigation')?.id).toBe('tabbar');
	});

	it('skips an element with visibility hidden', () => {
		document.body.innerHTML = '<nav data-tour="navigation" style="visibility: hidden"></nav>';

		expect(findAnchor('navigation')).toBeNull();
	});

	it('returns null when every element of the name is hidden', () => {
		document.body.innerHTML = '<div hidden style="display: none"><i data-tour="help"></i></div>';

		expect(findAnchor('help')).toBeNull();
	});
});
