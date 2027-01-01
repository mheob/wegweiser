import { inject, provideAppInitializer, signal } from '@angular/core';
import { provideRouter, Router, withHashLocation } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { ListedTask, ProjectDetail } from '@wegweiser/shared';
import { expect, waitFor } from 'storybook/test';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { ProjectPage } from '#/projects/project-page';
import { projectWith } from '#/projects/testing/fields-project';
import { projectPageProviders } from '#/projects/testing/project-page-providers';
import { provideNotificationSettings } from '#/settings/testing/fake-notification-settings';
import { Shell } from '#/shell/shell';
import { FIELDS, valueOf } from '#/tasks/testing/example-fields';
import { found } from '#/tasks/testing/story-drag';
import { IntroductionApi } from '#/tour/introduction-api';
import { StubIntroductionApi } from '#/tour/testing/stub-introduction-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** A window of 1440 px less the scroll bar that some systems give a place of its own. */
const WINDOW_WIDTH = 1425;

/** In cents, one for each task in the first two sections. */
const AMOUNTS = { hundredThousand: 10_000_000, million: 100_000_000, minus: -100_000_000 } as const;

const withAmount = (task: ListedTask, cents: number): ListedTask => ({
	...task,
	values: [valueOf.text('Garten'), valueOf.amount(cents)],
});

const example = projectWith(FIELDS.text, FIELDS.amount);
const PROJECT: ProjectDetail = {
	...example,
	tasks: Object.values(AMOUNTS).flatMap((cents, index) =>
		example.tasks.slice(index, index + 1).map((task) => withAmount(task, cents)),
	),
};

/**
 * @param cell - A cell with an amount.
 * @param part - What to look for in its text.
 * @returns On how many lines that part is.
 */
function linesOf(cell: Element, part: RegExp): number {
	const text = found(
		[...cell.querySelectorAll('span')]
			.map(({ firstChild }) => firstChild)
			.find((node) => node instanceof Text && part.test(node.data)),
	);
	const match = found(part.exec(text.nodeValue ?? ''));
	const range = document.createRange();
	range.setStart(text, match.index);
	range.setEnd(text, match.index + match[0].length);
	return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
}

const hashLocation = withHashLocation();

const meta = preview.meta({
	component: Shell,
	decorators: [
		applicationConfig({
			providers: [
				...projectPageProviders({ project: PROJECT }),
				// The hash location keeps the router away from the path of the Storybook iframe.
				provideRouter([{ component: ProjectPage, path: 'projekte/:id' }], hashLocation),
				provideAppInitializer(async () => inject(Router).navigateByUrl(`/projekte/${PROJECT.id}`)),
				{ provide: AppVersion, useValue: { version: signal('abc1234') } },
				{
					provide: WegIdentity,
					useValue: {
						identity: signal({
							address: 'Musterstraße 1, 12345 Musterstadt',
							contactEmail: 'beirat@example.org',
						}),
					},
				},
				provideNotificationSettings(),
				{ provide: IntroductionApi, useClass: StubIntroductionApi },
			],
		}),
	],
	parameters: {
		layout: 'fullscreen',
		viewport: {
			options: {
				laptop: { name: 'Laptop', styles: { height: '900px', width: `${String(WINDOW_WIDTH)}px` } },
			},
		},
	},
	title: 'Projects/Project in the shell',
});

/** Beside the open sidebar the list with its two default fields fits without scrolling sideways. */
export const InTheShell = meta.story({
	globals: { viewport: { isRotated: false, value: 'laptop' } },
	async play({ canvas, canvasElement }) {
		const [move] = await canvas.findAllByRole('button', { name: t('tasks.move.button') });
		await waitFor(async () => expect(window.innerWidth).toBe(WINDOW_WIDTH));
		// The font of the system is wider.
		await document.fonts.ready;
		const scroller = found(canvasElement.querySelector('.wg-table-wrap'));
		await expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
		await expect(move.getBoundingClientRect().right).toBeLessThanOrEqual(
			scroller.getBoundingClientRect().right,
		);
	},
});

/** The digits of an amount stay together; the sign of the currency may go to another line. */
export const LongAmounts = meta.story({
	globals: { viewport: { isRotated: false, value: 'laptop' } },
	async play({ canvas, canvasElement }) {
		await canvas.findAllByRole('button', { name: t('tasks.move.button') });
		await document.fonts.ready;
		const [amount, ...longer] = canvasElement.querySelectorAll('td.num');
		await expect(linesOf(amount, /\S.*\S/u)).toBe(1);
		await expect(longer).toHaveLength(2);
		for (const cell of longer) {
			// oxlint-disable-next-line no-await-in-loop -- one after the other
			await expect(linesOf(cell, /\d.*\d/u)).toBe(1);
		}
	},
});
