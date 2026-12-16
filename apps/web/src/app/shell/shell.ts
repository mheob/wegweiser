import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { NAV_ITEMS } from '#/shell/nav-items';
import { IconComponent } from '#/ui/icon';
import { WegLogoComponent } from '#/ui/weg-logo';
import { WordmarkComponent } from '#/ui/wordmark';

/** The frame of every page: skip link, side navigation, content, tab bar and footer. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		IconComponent,
		RouterLink,
		RouterLinkActive,
		RouterOutlet,
		WegLogoComponent,
		WordmarkComponent,
	],
	selector: 'app-shell',
	styleUrl: './shell.css',
	templateUrl: './shell.html',
})
export class Shell {
	protected readonly identity = inject(WegIdentity).identity;
	protected readonly navItems = NAV_ITEMS;
	protected readonly version = inject(AppVersion).version;
}
