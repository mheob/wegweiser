/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { ProjectDetail } from '@wegweiser/shared';
import { of } from 'rxjs';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { ADMIN_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideFields } from '#/fields/testing/fake-fields-api';
import { ProjectSettingsPage } from '#/projects/project-settings-page';
import { EXAMPLE_PROJECT, SECTIONS } from '#/projects/testing/example-project';
import { type ProjectsAnswers, provideProjects } from '#/projects/testing/fake-projects-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const MANAGED: ProjectDetail = { ...EXAMPLE_PROJECT, level: 'manage' };

const REPEATS = 20;
const LONG = 'Dach'.repeat(REPEATS);

function setup(answers: ProjectsAnswers = {}): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			provideProjects(undefined, { detail: MANAGED, ...answers }),
			provideFields(),
			provideFakeSession(ADMIN_ME),
			provideRouter([]),
			{
				provide: ActivatedRoute,
				useValue: { paramMap: of(convertToParamMap({ id: EXAMPLE_PROJECT.id })) },
			},
		],
	});
}

const meta = preview.meta({
	component: ProjectSettingsPage,
	title: 'Projects/Project settings',
});

export const Manage = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('projects.settings.heading') }),
		).toBeVisible();
		const name = canvas.getByLabelText(t('projects.settings.nameLabel'));
		await userEvent.clear(name);
		await userEvent.type(name, 'Garten{Enter}');
		await waitFor(async () => expect(canvas.getByText('Garten')).toBeVisible());
		await userEvent.click(
			canvas.getByRole('button', {
				name: t('projects.settings.downLabel', { name: 'Zu erledigen' }),
			}),
		);
		await waitFor(async () =>
			expect(
				canvas.getByRole('button', {
					name: t('projects.settings.downLabel', { name: 'Zu erledigen' }),
				}),
			).toHaveFocus(),
		);
	},
});

export const Sections = meta.story({
	decorators: [setup({ detail: { ...EXAMPLE_PROJECT, level: 'delete' } })],
	async play({ canvas }) {
		await expect(canvas.queryByLabelText(t('projects.settings.nameLabel'))).toBeNull();
		await expect(canvas.queryByRole('heading', { name: t('projects.settings.rights') })).toBeNull();
		await userEvent.type(
			canvas.getByLabelText(t('projects.settings.sectionName')),
			'Geplant{Enter}',
		);
		await expect(
			await canvas.findByLabelText(t('projects.settings.sectionNameOf', { name: 'Geplant' })),
		).toBeVisible();
	},
});

export const DeleteSection = meta.story({
	decorators: [setup()],
	async play({ canvas, canvasElement }) {
		await userEvent.click(
			canvas.getByRole('button', {
				name: t('projects.settings.deleteLabel', { name: 'Zu erledigen' }),
			}),
		);
		const dialog = within(canvasElement).getByRole('dialog');
		await userEvent.click(
			within(dialog).getByRole('button', { name: t('projects.settings.delete') }),
		);
		const target = within(dialog).getByLabelText(t('projects.settings.moveTo'));
		await expect(target).toHaveFocus();
		await userEvent.selectOptions(target, SECTIONS.done);
		await userEvent.click(
			within(dialog).getByRole('button', { name: t('projects.settings.delete') }),
		);
		await waitFor(async () => expect(canvas.queryByRole('dialog')).toBeNull());
		await waitFor(async () =>
			expect(
				canvas.getByLabelText(t('projects.settings.sectionNameOf', { name: 'In Arbeit' })),
			).toHaveFocus(),
		);
	},
});

export const RemoveException = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await userEvent.click(
			canvas.getByRole('button', {
				name: t('projects.settings.exceptionRemoveLabel', { name: 'Paula Probe' }),
			}),
		);
		await userEvent.click(canvas.getByRole('button', { name: t('projects.settings.rightsSave') }));
		await expect(canvas.getByRole('dialog')).toHaveTextContent('Paula Probe');
	},
});

export const Refused = meta.story({
	decorators: [setup({ change: { error: 'request_failed', ok: false } })],
	async play({ canvas }) {
		const board = canvas.getByLabelText(t('roles.board'));
		await userEvent.selectOptions(board, 'write');
		await userEvent.click(canvas.getByRole('button', { name: t('projects.settings.rightsSave') }));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(t('projects.problem.other'));
		await expect(board).toHaveValue('write');
	},
});

export const Archived = meta.story({
	decorators: [setup({ detail: { ...MANAGED, archived: true } })],
	async play({ canvas }) {
		await expect(canvas.getByText(t('projects.settings.archived'))).toBeVisible();
		await expect(canvas.getByLabelText(t('projects.settings.nameLabel'))).toHaveAttribute(
			'readonly',
		);
		await userEvent.click(canvas.getByRole('button', { name: t('projects.settings.restore') }));
		await expect(
			await canvas.findByRole('button', { name: t('projects.settings.archive') }),
		).toHaveFocus();
	},
});

export const LongNamesNarrow = meta.story({
	beforeEach() {
		document.documentElement.dataset['textsize'] = 'large';
		return () => {
			delete document.documentElement.dataset['textsize'];
		};
	},
	decorators: [
		setup({
			detail: {
				...MANAGED,
				name: LONG,
				sections: [{ id: SECTIONS.todo, name: LONG }],
			},
		}),
	],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas }) {
		await expect(canvas.getByText(t('projects.settings.lastSection'))).toBeVisible();
		await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
			document.documentElement.clientWidth,
		);
	},
});

export const Missing = meta.story({
	decorators: [setup({ detail: 'missing' })],
	async play({ canvas }) {
		await expect(
			canvas.getByRole('heading', { level: 1, name: t('pages.notFound.heading') }),
		).toBeVisible();
	},
});
