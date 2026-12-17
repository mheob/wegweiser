import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * The logo of the WEG, the sender: `bundle.css` shows the light file in light mode and the dark file
 * in dark mode. The paths are relative, like the icon sprite's. The alt text comes from the caller: the
 * shell passes the one of the WEG identity, pages before the sign-in a fixed one.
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
