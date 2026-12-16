import { expect } from 'storybook/test';

import preview from '../../../.storybook/preview';
import { WordmarkComponent } from './wordmark';

/** The smallest size of the wordmark in rem (`docs/agents/ui.md`). */
const MIN_SIZE_REM = 1.375;

/**
 * Reads the computed font size of an element.
 *
 * @param element - The element.
 * @returns The font size in pixels.
 */
function fontSizePx(element: Element): number {
	return Number(getComputedStyle(element).fontSize.replace(/px$/u, ''));
}

const meta = preview.meta({ component: WordmarkComponent, title: 'UI/Wordmark' });

export const Wordmark = meta.story({
	async play({ canvasElement }) {
		const wordmark = canvasElement.querySelector('.wg-wordmark');
		await expect(wordmark).toHaveTextContent(/^WEGweiser$/u);
		await expect(wordmark?.firstChild?.nodeType).toBe(Node.TEXT_NODE);
		await expect(wordmark?.firstChild?.textContent).toBe('WEG');
		await expect(canvasElement.querySelector('em.wg-wordmark__weiser')).toHaveTextContent(
			/^weiser$/u,
		);

		const rootSize = fontSizePx(document.documentElement);
		await expect(wordmark ? fontSizePx(wordmark) : 0).toBeGreaterThanOrEqual(
			MIN_SIZE_REM * rootSize,
		);
	},
});
