import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { WegIdentity } from '#/api/weg-identity';

/**
 * The logo of the WEG, the sender: `bundle.css` shows the light file in light mode and the dark file
 * in dark mode. The paths are relative, like the icon sprite's. The images appear once the alt text
 * is loaded, so no logo has an empty alt.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	selector: 'wg-weg-logo',
	styleUrl: './weg-logo.css',
	templateUrl: './weg-logo.html',
})
export class WegLogoComponent {
	private readonly weg = inject(WegIdentity);
	protected readonly alt = computed(() => this.weg.identity()?.logoAlt ?? null);
}
