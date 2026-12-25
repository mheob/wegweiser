/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { MeResponse, Person, PersonListResponse } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { PeoplePage } from '#/people/people-page';
import type { FakePeopleApi, PeopleAnswers } from '#/people/testing/fake-people-api';
import { providePeople } from '#/people/testing/fake-people-api';
import preview from '#storybook/preview';
import { storyLanguage, t } from '#storybook/translate';

/** @returns The last day of Max's invitation, as the people page writes it in the language of the story. */
function maxExpiryText(): string {
	return storyLanguage() === 'en' ? '8 January 2027' : '08.01.2027';
}

const MAX_ID = '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22';
const PAULA_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

/** The signed-in admin is Erika Beispiel, who is Beirat as well. */
const ME: MeResponse = {
	...ADMIN_ME,
	id: BOARD_ME.id,
	name: 'Erika Beispiel',
	roles: ['admin', 'board'],
};

const MAX: Person = {
	email: 'max@example.org',
	id: MAX_ID,
	invitationExpiresAt: '2027-01-08T10:00:00.000Z',
	locale: 'de',
	name: 'Max Muster',
	roles: ['property_management'],
	state: 'setup_open',
};

const LIST: PersonListResponse = {
	people: [
		{
			email: 'erika@example.org',
			id: BOARD_ME.id,
			invitationExpiresAt: null,
			locale: 'de',
			name: 'Erika Beispiel',
			roles: ['admin', 'board'],
			state: 'active',
		},
		MAX,
		{
			email: 'paula@example.org',
			id: PAULA_ID,
			invitationExpiresAt: null,
			locale: 'de',
			name: 'Paula Probe',
			roles: ['board'],
			state: 'deactivated',
		},
	],
};

const holder: { fake: FakePeopleApi | null } = { fake: null };

/**
 * The providers of the page for a story.
 *
 * @param answers - The answers of the changes.
 * @param list - The people the page shows.
 * @returns The application config.
 */
function setup(answers: PeopleAnswers = {}, list: PersonListResponse = LIST): ApplicationConfig {
	const people = providePeople(list, answers, (fake) => {
		holder.fake = fake;
	});
	return { providers: [people, provideFakeSession(ME), provideRouter([])] };
}

/**
 * @param canvasElement - The root of the story.
 * @param name - The name of the person.
 * @returns The row of that person.
 */
function rowOf(canvasElement: HTMLElement, name: string): HTMLElement {
	const row = within(canvasElement).getByRole('rowheader', { name }).closest('tr');
	if (row === null) throw new Error(`row of ${name} missing`);
	return row;
}

/**
 * Opens the deletion of Paula's data and confirms it with a reason.
 *
 * @param canvasElement - The root of the story.
 */
async function deletePaula(canvasElement: HTMLElement): Promise<void> {
	await userEvent.click(
		within(rowOf(canvasElement, 'Paula Probe')).getByRole('button', {
			name: t('people.action.anonymize'),
		}),
	);
	const dialog = within(await within(canvasElement).findByRole('dialog'));
	await userEvent.type(
		dialog.getByLabelText(t('people.anonymize.reasonLabel')),
		'Löschantrag vom 03.02.2027',
	);
	await userEvent.click(dialog.getByRole('button', { name: t('people.anonymize.confirm') }));
}

const meta = preview.meta({
	component: PeoplePage,
	title: 'People/People page',
});

export const List = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('people.heading') }),
		).toBeVisible();
		await expect(canvas.getByRole('button', { name: t('people.invite') })).toBeVisible();
		await expect(canvasElement.querySelectorAll('.wg-btn--primary')).toHaveLength(1);
		await Promise.all(
			(
				[
					'people.column.name',
					'people.column.email',
					'people.column.roles',
					'people.column.status',
				] as const
			).map(async (key) =>
				expect(canvas.getByRole('columnheader', { name: t(key) })).toBeVisible(),
			),
		);

		const erika = within(rowOf(canvasElement, 'Erika Beispiel'));
		await expect(erika.getByText(t('roles.board'))).toBeVisible();
		await expect(erika.getByText(t('roles.admin'))).toBeVisible();
		await expect(erika.getByText('erika@example.org')).toBeVisible();
		await expect(
			within(rowOf(canvasElement, 'Max Muster')).getByText(t('roles.property_management')),
		).toBeVisible();
	},
});

export const StatusWithIconAndWord = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvasElement }) {
		const states = [
			['Erika Beispiel', t('people.status.active'), 'check-circle'],
			['Max Muster', t('people.status.invitationOpen', { date: maxExpiryText() }), 'hourglass'],
			['Paula Probe', t('people.status.deactivated'), 'x-circle'],
		] as const;
		await Promise.all(
			states.map(async ([name, text, icon]) => {
				const chip = within(rowOf(canvasElement, name)).getByText(text);
				await expect(chip).toBeVisible();
				await expect(chip.querySelector('use')).toHaveAttribute('href', `icons.svg#${icon}`);
			}),
		);
	},
});

export const SetupOpenWithoutLink = meta.story({
	decorators: [
		applicationConfig(
			setup(
				{},
				{
					people: [{ ...MAX, invitationExpiresAt: null }],
				},
			),
		),
	],
	async play({ canvasElement }) {
		const chip = within(rowOf(canvasElement, 'Max Muster')).getByText(t('people.status.setupOpen'));
		await expect(chip).toBeVisible();
		await expect(chip.querySelector('use')).toHaveAttribute('href', 'icons.svg#circle-dashed');
	},
});

export const OwnRowActions = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvasElement }) {
		// The signed-in person's own row only offers the roles.
		const own = within(rowOf(canvasElement, 'Erika Beispiel'));
		await expect(own.getByRole('button', { name: t('people.action.changeRoles') })).toBeVisible();
		await expect(own.queryByRole('button', { name: t('people.action.reset') })).toBeNull();
		await expect(own.queryByRole('button', { name: t('people.action.deactivate') })).toBeNull();
		await expect(own.queryByRole('button', { name: t('people.action.reactivate') })).toBeNull();
	},
});

export const RowActionsByState = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvasElement }) {
		const other = within(rowOf(canvasElement, 'Max Muster'));
		await expect(other.getByRole('button', { name: t('people.action.changeRoles') })).toBeVisible();
		await expect(other.getByRole('button', { name: t('people.action.reset') })).toBeVisible();
		await expect(other.getByRole('button', { name: t('people.action.deactivate') })).toBeVisible();
		await expect(other.queryByRole('button', { name: t('people.action.reactivate') })).toBeNull();

		// A deactivated person can be reactivated, but not reset or deactivated again.
		const deactivated = within(rowOf(canvasElement, 'Paula Probe'));
		await expect(
			deactivated.getByRole('button', { name: t('people.action.changeRoles') }),
		).toBeVisible();
		await expect(
			deactivated.getByRole('button', { name: t('people.action.reactivate') }),
		).toBeVisible();
		await expect(deactivated.queryByRole('button', { name: t('people.action.reset') })).toBeNull();
		await expect(
			deactivated.queryByRole('button', { name: t('people.action.deactivate') }),
		).toBeNull();
	},
});

export const LastAdminError = meta.story({
	decorators: [applicationConfig(setup({ setRoles: { error: 'last_admin', ok: false } }))],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Erika Beispiel')).getByRole('button', {
				name: t('people.action.changeRoles'),
			}),
		);
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.click(dialog.getByRole('checkbox', { name: t('roles.admin') }));
		await userEvent.click(dialog.getByRole('button', { name: t('people.dialog.saveAction') }));
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(t('people.problem.lastAdmin'));
		await waitFor(async () => expect(alert).toHaveFocus());
		await expect(holder.fake?.received['setRoles']).toEqual([
			{ id: BOARD_ME.id, roles: ['board'] },
		]);
	},
});

export const ChangeRoles = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		const result = canvas.getByRole('status');
		await userEvent.click(
			within(rowOf(canvasElement, 'Max Muster')).getByRole('button', {
				name: t('people.action.changeRoles'),
			}),
		);
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.click(dialog.getByRole('checkbox', { name: t('roles.board') }));
		await userEvent.click(dialog.getByRole('button', { name: t('people.dialog.saveAction') }));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(holder.fake?.received['setRoles']).toEqual([
			{ id: MAX_ID, roles: ['board', 'property_management'] },
		]);
		await waitFor(async () =>
			expect(document.activeElement).toBe(
				within(rowOf(canvasElement, 'Max Muster')).getByRole('button', {
					name: t('people.action.changeRoles'),
				}),
			),
		);
		await waitFor(async () =>
			expect(result).toHaveTextContent(t('people.done.roles', { name: 'Max Muster' })),
		);
	},
});

export const InviteShowsLink = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('people.invite') }));
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.type(dialog.getByLabelText(t('people.dialog.nameLabel')), 'Paula Probe');
		await userEvent.type(
			dialog.getByLabelText(t('people.dialog.emailLabel')),
			'Paula.Probe@Example.org',
		);
		await userEvent.click(dialog.getByRole('checkbox', { name: t('roles.property_management') }));
		await userEvent.click(dialog.getByRole('button', { name: t('people.dialog.inviteAction') }));
		await expect(
			await canvas.findByRole('heading', { name: t('people.link.title', { name: 'Paula Probe' }) }),
		).toBeVisible();
		await expect(holder.fake?.received['invite']).toEqual([
			{
				email: 'paula.probe@example.org',
				locale: 'de',
				name: 'Paula Probe',
				roles: ['property_management'],
			},
		]);
	},
});

export const EmailTaken = meta.story({
	decorators: [applicationConfig(setup({ invite: { error: 'email_taken', ok: false } }))],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('people.invite') }));
		const dialog = within(await canvas.findByRole('dialog'));
		await userEvent.type(dialog.getByLabelText(t('people.dialog.nameLabel')), 'Max Muster');
		await userEvent.type(dialog.getByLabelText(t('people.dialog.emailLabel')), 'max@example.org');
		await userEvent.click(dialog.getByRole('checkbox', { name: t('roles.property_management') }));
		await userEvent.click(dialog.getByRole('button', { name: t('people.dialog.inviteAction') }));
		const alert = await dialog.findByRole('alert');
		await expect(alert).toHaveTextContent(t('people.problem.emailTaken'));
		await waitFor(async () => expect(alert).toHaveFocus());
		// The dialog stays open, so the person can correct the address.
		await expect(dialog.getByLabelText(t('people.dialog.emailLabel'))).toBeVisible();
	},
});

export const ResetShowsLink = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Max Muster')).getByRole('button', {
				name: t('people.action.reset'),
			}),
		);
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(
			dialog.getByText(t('people.confirm.resetText', { name: 'Max Muster' })),
		).toBeVisible();
		await userEvent.click(dialog.getByRole('button', { name: t('people.confirm.resetAction') }));
		await expect(
			await canvas.findByRole('heading', { name: t('people.link.title', { name: 'Max Muster' }) }),
		).toBeVisible();
		await expect(holder.fake?.received['reset']).toEqual([MAX_ID]);
	},
});

export const CancelReset = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Max Muster')).getByRole('button', {
				name: t('people.action.reset'),
			}),
		);
		await userEvent.click(
			within(await canvas.findByRole('dialog')).getByRole('button', { name: t('people.cancel') }),
		);
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(holder.fake?.received['reset']).toBeUndefined();
	},
});

export const Deactivate = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		const result = canvas.getByRole('status');
		await userEvent.click(
			within(rowOf(canvasElement, 'Max Muster')).getByRole('button', {
				name: t('people.action.deactivate'),
			}),
		);
		const dialog = within(await canvas.findByRole('dialog'));
		await expect(
			dialog.getByText(t('people.confirm.deactivateText', { name: 'Max Muster' })),
		).toBeVisible();
		await userEvent.click(
			dialog.getByRole('button', { name: t('people.confirm.deactivateAction') }),
		);
		await waitFor(async () => expect(holder.fake?.received['deactivate']).toEqual([MAX_ID]));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await waitFor(async () =>
			expect(document.activeElement).toBe(
				within(rowOf(canvasElement, 'Max Muster')).getByRole('button', {
					name: t('people.action.changeRoles'),
				}),
			),
		);
		await waitFor(async () =>
			expect(result).toHaveTextContent(t('people.done.deactivated', { name: 'Max Muster' })),
		);
	},
});

export const Reactivate = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Paula Probe')).getByRole('button', {
				name: t('people.action.reactivate'),
			}),
		);
		await expect(
			await canvas.findByRole('heading', { name: t('people.link.title', { name: 'Paula Probe' }) }),
		).toBeVisible();
		await expect(holder.fake?.received['reactivate']).toEqual([PAULA_ID]);
	},
});

export const StaleAction = meta.story({
	decorators: [applicationConfig(setup({ reset: { error: 'person_deactivated', ok: false } }))],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			within(rowOf(canvasElement, 'Max Muster')).getByRole('button', {
				name: t('people.action.reset'),
			}),
		);
		await userEvent.click(
			within(await canvas.findByRole('dialog')).getByRole('button', {
				name: t('people.confirm.resetAction'),
			}),
		);
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('people.problem.other'));
		// The list shows the real state again.
		await expect(holder.fake?.reloads).toBeGreaterThan(0);
	},
});

export const HistoryLink = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas }) {
		await expect(canvas.getByRole('link', { name: t('people.history') })).toHaveAttribute(
			'href',
			expect.stringMatching(/\/personen\/verlauf$/u),
		);
	},
});

export const DeletionOnlyForDeactivated = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		const buttons = canvas.getAllByRole('button', { name: t('people.action.anonymize') });
		await expect(buttons).toHaveLength(1);
		await expect(rowOf(canvasElement, 'Paula Probe')).toContainElement(buttons[0] ?? null);
	},
});

export const DeleteData = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		const done = canvas.getByRole('status');
		await deletePaula(canvasElement);
		// Her row goes away, so the page says that it worked and takes the focus there.
		await waitFor(async () => expect(done).toHaveTextContent(t('people.anonymize.done')));
		await waitFor(async () => expect(done).toHaveFocus());
		await expect(canvas.queryByRole('dialog')).toBeNull();
		await expect(holder.fake?.received['anonymize']).toEqual([
			{ id: PAULA_ID, reason: 'Löschantrag vom 03.02.2027' },
		]);
	},
});

export const DeletionRefused = meta.story({
	decorators: [applicationConfig(setup({ anonymize: { error: 'not_deactivated', ok: false } }))],
	async play({ canvas, canvasElement }) {
		await deletePaula(canvasElement);
		const alert = await canvas.findByRole('alert');
		await expect(alert).toHaveTextContent(t('people.problem.notDeactivated'));
		await waitFor(async () => expect(alert).toHaveFocus());
		// Someone reactivated her meanwhile: the list shows the real state again.
		await expect(holder.fake?.reloads).toBeGreaterThan(0);
	},
});
