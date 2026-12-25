/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { PeopleHistoryPage } from '#/people/people-history-page';
import { ANONYMIZED, INVITED, ROLES_CHANGED } from '#/people/testing/example-history';
import { type HistoryPageAnswer, provideHistory } from '#/people/testing/fake-audit-api';
import preview from '#storybook/preview';
import { storyLanguage, t } from '#storybook/translate';

/** @returns The times of the entries in Berlin, in the language of the story. */
function times(): Record<'anonymized' | 'invited' | 'rolesChanged', string> {
	const english = storyLanguage() === 'en';
	return {
		anonymized: english ? '2 July 2027, 00:30' : '02.07.2027, 00:30',
		invited: english ? '8 January 2027, 11:05' : '08.01.2027, 11:05',
		rolesChanged: english ? '3 February 2027, 09:00' : '03.02.2027, 09:00',
	};
}

/**
 * @param pages - The pages the history hands out.
 * @returns The application config of a story.
 */
function setup(...pages: readonly HistoryPageAnswer[]): ApplicationConfig {
	return { providers: [provideHistory(...pages), provideRouter([])] };
}

/**
 * @param root - The root of the story.
 * @param time - The time of an entry as the page shows it.
 * @returns The row of that entry.
 */
function rowAt(root: HTMLElement, time: string): HTMLElement {
	return within(root).getByRole('row', { name: new RegExp(time, 'u') });
}

const meta = preview.meta({
	component: PeopleHistoryPage,
	title: 'People/Rights history',
});

export const Entries = meta.story({
	decorators: [applicationConfig(setup([ANONYMIZED, ROLES_CHANGED, INVITED]))],
	async play({ canvas, canvasElement }) {
		await expect(canvas.getByRole('heading', { level: 1, name: t('audit.heading') })).toBeVisible();
		await expect(await canvas.findByRole('table', { name: t('audit.heading') })).toBeVisible();

		const invited = within(rowAt(canvasElement, times().invited));
		await expect(invited.getByText('Erika Beispiel')).toBeVisible();
		await expect(invited.getByText('Max Muster')).toBeVisible();
		await expect(invited.getByText('–')).toBeVisible();
	},
});

export const DeletedPeopleAndTheAppItself = meta.story({
	decorators: [applicationConfig(setup([ANONYMIZED, ROLES_CHANGED]))],
	async play({ canvas, canvasElement }) {
		await canvas.findByRole('table');
		const anonymized = rowAt(canvasElement, times().anonymized);
		await expect(anonymized).toHaveTextContent(t('audit.automatic'));
		await expect(anonymized).toHaveTextContent(t('audit.action.user.anonymized'));
		await expect(anonymized).toHaveTextContent(t('audit.reason.deactivated3Years'));

		const changed = within(rowAt(canvasElement, times().rolesChanged));
		const after = `${t('roles.board')}, ${t('roles.admin')}`;
		const before = t('roles.property_management');
		await expect(changed.getByText(t('audit.deletedPerson'))).toBeVisible();
		await expect(
			changed.getByText(t('audit.action.user.roles_changed', { after, before })),
		).toBeVisible();
	},
});

export const BackToThePeople = meta.story({
	decorators: [applicationConfig(setup([INVITED]))],
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: t('audit.toPeople') })).toHaveAttribute(
			'href',
			expect.stringMatching(/\/personen$/u),
		);
	},
});

export const Empty = meta.story({
	decorators: [applicationConfig(setup([]))],
	async play({ canvas }) {
		await expect(await canvas.findByText(t('audit.empty'))).toBeVisible();
		await expect(canvas.queryByRole('table')).toBeNull();
	},
});

export const LoadMore = meta.story({
	decorators: [applicationConfig(setup([ANONYMIZED, ROLES_CHANGED], [INVITED]))],
	async play({ canvas }) {
		await userEvent.click(await canvas.findByRole('button', { name: t('audit.loadMore') }));
		const added = await canvas.findByRole('rowheader', { name: times().invited });
		await expect(added).toBeVisible();
		// The button is gone on the last page: the focus goes to the first entry that came in.
		await waitFor(async () => expect(added).toHaveFocus());
		await expect(canvas.queryByRole('button', { name: t('audit.loadMore') })).toBeNull();
	},
});

export const LoadFails = meta.story({
	decorators: [applicationConfig(setup('failed'))],
	async play({ canvas }) {
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('audit.problem'));
		await expect(canvas.queryByText(t('audit.empty'))).toBeNull();
	},
});

export const LoadMoreFails = meta.story({
	decorators: [applicationConfig(setup([INVITED], 'failed'))],
	async play({ canvas }) {
		await userEvent.click(await canvas.findByRole('button', { name: t('audit.loadMore') }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('audit.problem'));
		// What is there stays, and the person can try again.
		await expect(canvas.getByRole('rowheader', { name: times().invited })).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('audit.loadMore') })).toBeVisible();
	},
});
