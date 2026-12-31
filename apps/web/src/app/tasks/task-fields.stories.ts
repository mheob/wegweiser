/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { applicationConfig } from '@storybook/angular-vite';
import type { ApiErrorCode, MeResponse } from '@wegweiser/shared';
import { expect, userEvent } from 'storybook/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideStubRouter } from '#/auth/testing/stub-router';
import { FIELDS, OPTIONS } from '#/fields/testing/example-fields';
import {
	EMPTY_TASK_FIELDS,
	TASK_FIELDS,
	withFieldValue,
} from '#/fields/testing/example-task-fields';
import { provideFields } from '#/fields/testing/fake-fields-api';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { EXAMPLE_PROVIDER, EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import { provideProviders } from '#/providers/testing/fake-providers-api';
import { TaskFieldsComponent } from '#/tasks/task-fields';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { ERIKA, exampleDetail, GONE } from '#/tasks/testing/example-task';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';
const PAULA = { active: true, id: 'cccccccc-0000-4000-8000-000000000001', name: 'Paula Probe' };
const ARCHIVED = EXAMPLE_PROVIDERS.filter(({ archivedAt }) => archivedAt !== null).map(
	({ company, id }) => ({ archived: true, company, id }),
)[0];
/** The person and the company of the task can no longer be chosen. */
const GONE_CHOICES = withFieldValue(FIELDS.company, ARCHIVED, withFieldValue(FIELDS.contact, GONE));

/**
 * @param refuse - What every change is refused with; without it, they work.
 * @param me - The signed-in person.
 * @returns The decorator.
 */
function setup(
	refuse?: ApiErrorCode,
	me: MeResponse = BOARD_ME,
): ReturnType<typeof applicationConfig> {
	return applicationConfig({
		providers: [
			provideProjects(),
			provideFields(undefined, refuse ? { change: { error: refuse, ok: false } } : {}),
			provideProviders(),
			provideFakeSession(me),
			provideStubRouter(),
			TaskRouteState,
			TaskSaves,
		],
	});
}

const meta = preview.meta({
	args: {
		editable: true,
		people: [ERIKA, PAULA],
		task: exampleDetail({ fields: [...TASK_FIELDS] }),
	},
	component: TaskFieldsComponent,
	title: 'Tasks/Task fields',
});

export const AllTypes = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByLabelText('Aktenzeichen')).toHaveValue('AZ 12/2027');
		await expect(canvas.getByLabelText('Ort')).toHaveDisplayValue('Treppenhaus');
		await expect(canvas.getByLabelText('Vor Ort dabei')).toHaveDisplayValue('Erika Beispiel');
		await expect(canvas.getByLabelText('Firma')).toHaveDisplayValue(EXAMPLE_PROVIDER.company);
		await expect(canvas.getByRole('link', { name: 'info@example.org' })).toBeVisible();
	},
});

/** Everything works without a mouse, and nobody loses the place. */
export const Empty = meta.story({
	args: { task: exampleDetail({ fields: [...EMPTY_TASK_FIELDS] }) },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.queryByRole('link')).not.toBeInTheDocument();
		await userEvent.tab();
		await expect(canvas.getByLabelText('Aktenzeichen')).toHaveFocus();
		await userEvent.keyboard('AZ 13{Enter}');
		await userEvent.tab();
		await expect(canvas.getByLabelText('Zählerstand in kWh')).toHaveFocus();
		await expect(canvas.getByLabelText('Aktenzeichen')).toHaveValue('AZ 13');
		await userEvent.selectOptions(canvas.getByLabelText('Ort'), 'Keller');
		await expect(canvas.getByLabelText('Ort')).toHaveValue(OPTIONS.cellar);
		await expect(canvas.queryByRole('alert')).not.toBeInTheDocument();
	},
});

/** Without the permission for the providers, there is only the name of the company. */
export const WithoutContactDetails = meta.story({
	decorators: [setup(undefined, { ...BOARD_ME, permissions: ['amounts.read'] })],
	async play({ canvas }) {
		await expect(canvas.getByLabelText('Firma')).toHaveDisplayValue(EXAMPLE_PROVIDER.company);
		await expect(canvas.queryByRole('link')).not.toBeInTheDocument();
	},
});

export const NoLongerToChoose = meta.story({
	args: { task: exampleDetail({ fields: GONE_CHOICES }) },
	decorators: [setup()],
	async play({ canvas }) {
		await expect(canvas.getByLabelText('Vor Ort dabei')).toHaveDisplayValue(
			t('tasks.fields.marked', { mark: t('tasks.person.inactive'), name: 'Max Muster' }),
		);
		await expect(canvas.getByLabelText('Firma')).toHaveDisplayValue(
			t('tasks.fields.marked', {
				mark: t('providers.archived'),
				name: 'Straßenglanz Reinigung',
			}),
		);
	},
});

export const ReadOnly = meta.story({
	args: {
		editable: false,
		task: exampleDetail({
			fields: withFieldValue(FIELDS.reference, null, GONE_CHOICES),
			level: 'read',
		}),
	},
	decorators: [setup()],
	async play({ canvas, canvasElement }) {
		await expect(canvasElement.querySelectorAll('input, select')).toHaveLength(0);
		await expect(canvas.getByText(t('tasks.fields.none'))).toBeVisible();
		await expect(canvas.getByText('Treppenhaus')).toBeVisible();
		await expect(canvas.getByText(t('providers.archived'))).toBeVisible();
		await expect(canvas.getByText(t('tasks.person.inactive'))).toBeVisible();
	},
});

/** Letters are no number in any language; the text stays with an example. */
export const UnclearNumbers = meta.story({
	decorators: [setup()],
	async play({ canvas }) {
		for (const label of ['Zählerstand in kWh', t('tasks.fields.amountLabel', { name: 'Kosten' })]) {
			const field = canvas.getByLabelText(label);
			// oxlint-disable-next-line eslint/no-await-in-loop -- a person types one after the other
			await userEvent.clear(field);
			// oxlint-disable-next-line eslint/no-await-in-loop -- a person types one after the other
			await userEvent.type(field, 'etwa 12{Enter}');
			// oxlint-disable-next-line eslint/no-await-in-loop -- a person types one after the other
			await expect(field).toHaveValue('etwa 12');
			// oxlint-disable-next-line eslint/no-await-in-loop -- a person types one after the other
			await expect(field).toBeInvalid();
		}
		await expect(canvas.getAllByRole('alert')).toHaveLength(2);
	},
});

export const Refused = meta.story({
	decorators: [setup('not_found')],
	async play({ canvas }) {
		const reference = canvas.getByLabelText('Aktenzeichen');
		await userEvent.clear(reference);
		await userEvent.type(reference, 'AZ 13{Enter}');
		await expect(await canvas.findByText(t('tasks.fields.gone'))).toBeVisible();
		await expect(reference).toHaveValue('AZ 13');
		const place = canvas.getByLabelText('Ort');
		await userEvent.selectOptions(place, 'Keller');
		await expect(await canvas.findByText(t('tasks.fields.optionGone'))).toBeVisible();
		await expect(place).toHaveDisplayValue('Treppenhaus');
	},
});

export const LongNamesNarrow = meta.story({
	args: {
		task: exampleDetail({
			fields: TASK_FIELDS.map((field) =>
				Object.assign(structuredClone(field), { name: `${LONG}${LONG}` }),
			),
		}),
	},
	decorators: [setup()],
	globals: { viewport: { isRotated: false, value: 'mobile1' } },
	async play({ canvas, canvasElement }) {
		await expect(canvas.getAllByRole('textbox')[0]).toBeVisible();
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
	},
});
