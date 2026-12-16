import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { IconName } from '#/ui/icon-names';

/**
 * An icon of the sprite `icons.svg`: decorative without a label, an image with one. The sprite path is
 * relative: the app resolves it against `<base href="/">`, the Storybook against its own location.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	selector: 'wg-icon',
	styleUrl: './icon.css',
	templateUrl: './icon.html',
})
export class IconComponent {
	public readonly name = input.required<IconName>();
	/** What the icon means, for screen readers. Leave it out when text next to the icon says it. */
	public readonly label = input<string>();
}
