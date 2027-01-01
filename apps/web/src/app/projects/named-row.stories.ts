import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import { registerProjectSettingsTexts } from '@wegweiser/shared';
import { expect, userEvent } from 'storybook/test';

import { NamedRowComponent } from '#/projects/named-row';
import { EXAMPLE_ROWS, exampleRows } from '#/projects/testing/example-rows';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import preview from '#storybook/preview';
import { t } from '#storybook/translate';

/** Holds the rows, as the lists of the settings do. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NamedRowComponent],
	selector: 'app-named-row-story',
	template: `
		@for (row of all; track row.id; let index = $index) {
			@if (index === 0) {
				<app-named-row
					[rows]="rows"
					[row]="row"
					[index]="index"
					[note]="note()"
					[keptBy]="reason() === null ? null : 'kept'"
				>
					@if (reason(); as text) {
						<p id="kept" class="wg-hint">{{ text }}</p>
					}
				</app-named-row>
			}
		}
	`,
})
class NamedRowStory {
	public readonly note = input<string | null>(null);
	public readonly reason = input<string | null>(null);
	protected readonly all = EXAMPLE_ROWS;
	protected readonly rows = exampleRows();
}

const NAME = 'Zu erledigen';

const meta = preview.meta({
	beforeEach() {
		registerProjectSettingsTexts();
	},
	component: NamedRowStory,
	decorators: [applicationConfig({ providers: [provideProjects()] })],
	title: 'Projects/Named row',
});

export const WithNote = meta.story({
	args: { note: 'Typ: Text' },
	async play({ canvas }) {
		const name = canvas.getByLabelText(t('projects.settings.sectionNameOf', { name: NAME }));
		await expect(name).toHaveValue(NAME);
		await expect(name).toHaveAccessibleDescription('Typ: Text');
		await expect(
			canvas.getByRole('button', { name: t('projects.settings.upLabel', { name: NAME }) }),
		).toHaveAttribute('aria-disabled', 'true');
		await expect(
			canvas.getByRole('button', { name: t('projects.settings.downLabel', { name: NAME }) }),
		).toHaveAttribute('aria-disabled', 'false');
	},
});

export const Kept = meta.story({
	args: { reason: 'Das bleibt hier.' },
	async play({ canvas }) {
		const button = canvas.getByRole('button', {
			name: t('projects.settings.deleteLabel', { name: NAME }),
		});
		await expect(button).toHaveAttribute('aria-disabled', 'true');
		await expect(button).toHaveAccessibleDescription('Das bleibt hier.');
	},
});

/** The note and the error both describe the field; what was typed stays. */
export const Refused = meta.story({
	args: { note: 'Typ: Text' },
	async play({ canvas }) {
		const name = canvas.getByLabelText(t('projects.settings.sectionNameOf', { name: NAME }));
		await userEvent.clear(name);
		await userEvent.type(name, 'Erledigt{Enter}');
		await expect(await canvas.findByRole('alert')).toHaveTextContent(
			t('projects.problem.nameTaken'),
		);
		await expect(name).toHaveAccessibleDescription(`Typ: Text ${t('projects.problem.nameTaken')}`);
		await expect(name).toHaveValue('Erledigt');
	},
});
