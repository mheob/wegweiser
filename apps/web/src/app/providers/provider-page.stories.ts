/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { HttpStatusCode } from '@angular/common/http';
import { type ApplicationConfig, inject, provideAppInitializer } from '@angular/core';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { Provider } from '@wegweiser/shared';
import { of } from 'rxjs';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideStubRouter } from '#/auth/testing/stub-router';
import { TASKS } from '#/projects/testing/example-project';
import { ProviderPage } from '#/providers/provider-page';
import { EXAMPLE_PROVIDER, EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { LostSaves } from '#/tasks/lost-saves';
import { TaskReturn } from '#/tasks/task-origin';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const NO_DETAILS = { address: null, contacts: [], email: null, note: null, phone: null };

/**
 * @param provider - The provider the page shows.
 * @param state - How the load stands; without it, the provider is there.
 * @returns The application config.
 */
function setup(provider?: Provider, state?: number | 'loading' | 'refusing'): ApplicationConfig {
	return {
		providers: [
			provideProviders(EXAMPLE_PROVIDERS, state, provider),
			provideFakeSession(BOARD_ME),
			provideStubRouter(),
			{
				provide: ActivatedRoute,
				useValue: { paramMap: of(convertToParamMap({ id: EXAMPLE_PROVIDER.id })) },
			},
		],
	};
}

const meta = preview.meta({
	component: ProviderPage,
	title: 'Providers/Provider page',
});

export const Active = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: EXAMPLE_PROVIDER.company }),
		).toBeVisible();
		await expect(canvas.getByRole('link', { name: 'info@example.org' })).toHaveAttribute(
			'href',
			'mailto:info@example.org',
		);
		await expect(canvasElement.querySelectorAll('.wg-btn--primary')).toHaveLength(1);
		await expect(
			canvas.getByRole('heading', { level: 2, name: t('providers.page.tasks') }),
		).toBeVisible();
	},
});

/** The form goes away with the focus; the message takes it. */
export const Edited = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('providers.page.edit') }));
		const form = await canvas.findByRole('dialog', { name: t('providers.form.editTitle') });
		const role = within(form).getByRole('textbox', { name: t('providers.form.contactRole') });
		await userEvent.clear(role);
		await userEvent.type(role, 'Notdienst');
		await userEvent.click(within(form).getByRole('button', { name: t('providers.form.save') }));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(canvas.getByText('Notdienst')).toBeVisible();
		await waitFor(async () => expect(canvas.getByRole('status')).toHaveFocus());
		await expect(canvas.getByRole('status')).toHaveTextContent(t('providers.page.saved'));
	},
});

/** After a discarded form the focus is back on the button that opened it. */
export const DiscardedForm = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas }) {
		const edit = canvas.getByRole('button', { name: t('providers.page.edit') });
		await userEvent.click(edit);
		const form = await canvas.findByRole('dialog');
		await userEvent.type(
			within(form).getByRole('textbox', { name: t('providers.form.company') }),
			' KG',
		);
		await userEvent.click(within(form).getByRole('button', { name: t('providers.form.cancel') }));
		await userEvent.click(
			await canvas.findByRole('button', { name: t('providers.form.discardAction') }),
		);
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await expect(edit).toHaveFocus();
	},
});

/** The button that opened the form is gone when it closes: the focus goes to what says why. */
export const LostPermission = meta.story({
	decorators: [applicationConfig(setup(undefined, 'refusing'))],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('providers.page.edit') }));
		const form = within(await canvas.findByRole('dialog'));
		await userEvent.click(form.getByRole('button', { name: t('providers.form.save') }));
		await expect(await form.findByText(t('providers.form.forbidden'))).toBeVisible();
		await userEvent.click(form.getByRole('button', { name: t('providers.form.cancel') }));
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await waitFor(async () => expect(canvas.getByRole('alert')).toHaveFocus());
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('providers.problem.forbidden'));
	},
});

export const Archived = meta.story({
	decorators: [
		applicationConfig(setup({ ...EXAMPLE_PROVIDER, archivedAt: '2126-11-02T09:00:00.000Z' })),
	],
	async play({ canvas, canvasElement }) {
		const banner = canvasElement.querySelector('#provider-archived');
		await expect(banner).toHaveTextContent(t('providers.archived'));
		await expect(banner).toHaveTextContent(/2129/u);
		const button = canvas.getByRole('button', { name: t('providers.page.restore') });
		await userEvent.click(button);
		await waitFor(async () =>
			expect(canvas.getByRole('status')).toHaveTextContent(t('providers.page.restored')),
		);
		await expect(button).toHaveTextContent(t('providers.page.archive'));
		await expect(button).toHaveFocus();
	},
});

export const DetailsDeleted = meta.story({
	decorators: [
		applicationConfig(
			setup({ ...EXAMPLE_PROVIDER, ...NO_DETAILS, archivedAt: '2020-03-02T09:00:00.000Z' }),
		),
	],
	async play({ canvas, canvasElement }) {
		await expect(canvasElement.querySelector('#provider-archived')).toHaveTextContent(/2023/u);
		await expect(canvas.getByText(t('providers.page.contactsNone'))).toBeVisible();
		await expect(canvas.getAllByText(t('providers.notGiven'))).toHaveLength(4);
	},
});

export const AsksBeforeDeleting = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas }) {
		await userEvent.click(canvas.getByRole('button', { name: t('providers.page.delete') }));
		const question = await canvas.findByRole('dialog', {
			name: t('providers.page.deleteTitle', { company: EXAMPLE_PROVIDER.company }),
		});
		await expect(question).toHaveTextContent(t('providers.page.deleteText'));
	},
});

/** The question is gone, the focus is back beside the button that archives instead. */
export const InUse = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas }) {
		const remove = canvas.getByRole('button', { name: t('providers.page.delete') });
		await userEvent.click(remove);
		const question = within(await canvas.findByRole('dialog'));
		await userEvent.click(question.getByRole('button', { name: t('providers.page.delete') }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('providers.problem.inUse'));
		await expect(canvas.queryByRole('dialog')).toBeNull();
		await expect(remove).toHaveFocus();
		await userEvent.tab({ shift: true });
		await expect(canvas.getByRole('button', { name: t('providers.page.archive') })).toHaveFocus();
	},
});

export const Loading = meta.story({
	decorators: [applicationConfig(setup(undefined, 'loading'))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('providers.page.loading'))).toBeVisible();
	},
});

export const Missing = meta.story({
	decorators: [applicationConfig(setup(undefined, HttpStatusCode.NotFound))],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('pages.notFound.heading') }),
		).toBeVisible();
	},
});

/** A task that was opened here was closed, and meanwhile the provider was deleted. */
export const MissingAfterTask = meta.story({
	decorators: [
		applicationConfig({
			providers: [
				...setup(undefined, HttpStatusCode.NotFound).providers,
				provideAppInitializer(() => {
					inject(TaskReturn).leave(`/dienstleister/${EXAMPLE_PROVIDER.id}`, TASKS.gutter);
					inject(LostSaves).add({
						account: BOARD_ME.id,
						code: 'forbidden',
						field: t('tasks.column.name'),
						name: 'Dachrinne reinigen',
						text: 'Dachrinne und Fallrohre reinigen',
					});
				}),
			],
		}),
	],
	async play({ canvas }) {
		const heading = canvas.getByRole('heading', { level: 1, name: t('pages.notFound.heading') });
		await waitFor(async () => expect(heading).toHaveFocus());
		await expect(canvas.getByText(/Dachrinne und Fallrohre reinigen/u)).toBeVisible();
	},
});

/** The person lost the role while the page was open. */
export const Forbidden = meta.story({
	decorators: [applicationConfig(setup(undefined, HttpStatusCode.Forbidden))],
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(t('providers.problem.forbidden'));
		await expect(canvas.queryByRole('button')).toBeNull();
	},
});

/** Long names without spaces wrap on a phone with large text. */
export const Narrow = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	decorators: [
		applicationConfig(
			setup({
				...EXAMPLE_PROVIDER,
				archivedAt: '2126-11-02T09:00:00.000Z',
				company: 'Treppenhausfluruntergeschossbeleuchtungserneuerungsgesellschaft',
				email: 'treppenhausfluruntergeschossbeleuchtungserneuerung@example.org',
			}),
		),
	],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play() {
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
	},
});
