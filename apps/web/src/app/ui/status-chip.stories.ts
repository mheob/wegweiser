import type { StoryContext } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { STATUS_META, type StatusKind } from '#/ui/status';
import { StatusChipComponent } from '#/ui/status-chip';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const meta = preview.meta({ component: StatusChipComponent, title: 'UI/Status chip' });

/**
 * The story of one status, checked against its label, icon and variant in `STATUS_META`.
 *
 * @param status - The status to show.
 * @returns The input for `meta.story`.
 */
function statusStory(status: StatusKind): {
	args: { status: StatusKind };
	play: (context: StoryContext) => Promise<void>;
} {
	const { icon, labelKey, variant } = STATUS_META[status];
	return {
		args: { status },
		async play({ canvas, canvasElement }: StoryContext) {
			await expect(canvas.getByText(t(labelKey))).toBeVisible();
			await expect(canvasElement.querySelector('use')).toHaveAttribute('href', `icons.svg#${icon}`);
			await expect(canvasElement.querySelector('.wg-chip')).toHaveClass(`wg-chip--${variant}`);
		},
	};
}

export const Draft = meta.story(statusStory('draft'));
export const InReview = meta.story(statusStory('in-review'));
export const AwaitingApproval = meta.story(statusStory('awaiting-approval'));
export const Query = meta.story(statusStory('query'));
export const Approved = meta.story(statusStory('approved'));
export const Rejected = meta.story(statusStory('rejected'));
export const Done = meta.story(statusStory('done'));
export const Overdue = meta.story(statusStory('overdue'));
