import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * The logo of the WEG, the sender: `bundle.css` shows the light file in light mode and the dark file
 * in dark mode. The paths are relative, like the icon sprite's. The alt text comes from the caller: the
 * shell builds it from the message `shell.logoAlt` and the address of the WEG, and the sign-in,
 * setup and invitation pages pass `auth.logoAlt`.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	selector: 'wg-weg-logo',
	styleUrl: './weg-logo.css',
	templateUrl: './weg-logo.html',
})
export class WegLogoComponent {
	public readonly alt = input.required<string>();
}
