/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import type { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import type { NotificationMode } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { NotificationSettings } from '#/settings/notification-settings';
import {
	type FakeNotificationSettingsApi,
	type NotificationAnswers,
	provideNotificationSettings,
} from '#/settings/testing/fake-notification-settings';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** The index of the last entry of a list. */
const LAST = -1;

const holder: { fake: FakeNotificationSettingsApi | null } = { fake: null };

/**
 * @param answers - The state and the answers of the server.
 * @returns The application config of a story.
 */
function setup(answers: NotificationAnswers = {}): ApplicationConfig {
	return {
		providers: [
			provideRouter([]),
			provideNotificationSettings(answers, (fake) => {
				holder.fake = fake;
			}),
		],
	};
}

/**
 * @param canvasElement - The root of the story.
 * @param mode - A mode.
 * @returns Its radio.
 */
function radio(canvasElement: HTMLElement, mode: NotificationMode): HTMLElement {
	return within(canvasElement).getByRole('radio', {
		name: t(`settings.notifications.${mode}.label`),
	});
}

const meta = preview.meta({
	component: NotificationSettings,
	title: 'Settings/Notification settings',
});

export const Daily = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await expect(
			canvas.getByRole('group', { name: t('settings.notifications.legend') }),
		).toBeVisible();
		await expect(radio(canvasElement, 'daily')).toBeChecked();
		await expect(radio(canvasElement, 'daily')).toHaveAccessibleDescription(
			t('settings.notifications.daily.description'),
		);
		await expect(canvas.getByText(t('settings.notifications.hint'))).toBeVisible();
		await expect(canvas.queryByText(t('settings.notifications.mailOff'))).toBeNull();
	},
});

export const SaveImmediate = meta.story({
	decorators: [applicationConfig(setup())],
	async play({ canvas, canvasElement }) {
		await userEvent.click(radio(canvasElement, 'immediate'));
		await expect(await canvas.findByText(t('settings.notifications.saved'))).toBeVisible();
		await expect(canvas.getByRole('status')).toHaveTextContent(t('settings.notifications.saved'));
		await expect(holder.fake?.saved).toEqual(['immediate']);
		await expect(radio(canvasElement, 'immediate')).toBeChecked();
	},
});

export const SaveFails = meta.story({
	decorators: [applicationConfig(setup({ save: { error: 'request_failed', ok: false } }))],
	async play({ canvas, canvasElement }) {
		await userEvent.click(radio(canvasElement, 'immediate'));
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			t('settings.notifications.failed'),
		);
		await waitFor(async () => expect(radio(canvasElement, 'daily')).toBeChecked());
		await expect(canvas.queryByText(t('settings.notifications.saved'))).toBeNull();
	},
});

/** The arrow keys pass every radio on their way: the last one is what counts. */
export const ArrowKeysKeepTheLastPick = meta.story({
	decorators: [applicationConfig(setup({ settings: { email: 'immediate', mailEnabled: true } }))],
	async play({ canvas, canvasElement }) {
		radio(canvasElement, 'immediate').focus();
		await userEvent.keyboard('{ArrowDown}{ArrowDown}');
		await expect(await canvas.findByText(t('settings.notifications.saved'))).toBeVisible();
		await expect(radio(canvasElement, 'off')).toBeChecked();
		await expect(holder.fake?.saved.at(LAST)).toBe('off');
	},
});

export const MailOff = meta.story({
	decorators: [applicationConfig(setup({ settings: { email: 'daily', mailEnabled: false } }))],
	async play({ canvas }) {
		await expect(canvas.getByText(t('settings.notifications.mailOff'))).toBeVisible();
	},
});

export const Loading = meta.story({
	decorators: [applicationConfig(setup({ settings: null }))],
	async play({ canvas }) {
		await Promise.all(
			canvas.getAllByRole('radio').map(async (choice) => expect(choice).toBeDisabled()),
		);
	},
});

export const LoadFails = meta.story({
	decorators: [applicationConfig(setup({ settings: 'failed' }))],
	async play({ canvas }) {
		await expect(canvas.getByRole('alert')).toHaveTextContent(
			t('settings.notifications.loadFailed'),
		);
	},
});
