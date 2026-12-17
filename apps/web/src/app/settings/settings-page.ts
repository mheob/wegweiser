import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SettingsStore, type TextSize, type ThemePreference } from '#/settings/settings-store';

/** The settings of this device: theme and text size. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [RouterLink],
	selector: 'app-settings-page',
	styleUrl: './settings-page.css',
	templateUrl: './settings-page.html',
})
export class SettingsPage {
	protected readonly settings = inject(SettingsStore);

	protected readonly themes: readonly { label: string; value: ThemePreference }[] = [
		{ label: 'Wie das System', value: 'system' },
		{ label: 'Hell', value: 'light' },
		{ label: 'Dunkel', value: 'dark' },
	];

	protected readonly textSizes: readonly { label: string; value: TextSize }[] = [
		{ label: 'Normal', value: 'normal' },
		{ label: 'Groß', value: 'large' },
	];
}
