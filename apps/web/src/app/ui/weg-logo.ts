import { ChangeDetectionStrategy, Component } from '@angular/core';

import { WEG_IDENTITY } from '../weg-identity';

/**
 * The logo of the WEG, the sender: `bundle.css` shows the light file in light mode and the dark file
 * in dark mode. The paths are relative, like the icon sprite's.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	selector: 'wg-weg-logo',
	styleUrl: './weg-logo.css',
	templateUrl: './weg-logo.html',
})
export class WegLogoComponent {
	protected readonly alt = WEG_IDENTITY.logoAlt;
}
