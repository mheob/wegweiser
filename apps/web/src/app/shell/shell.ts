import {
	ChangeDetectionStrategy,
	Component,
	type ElementRef,
	inject,
	viewChild,
} from '@angular/core';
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

	private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

	/**
	 * Moves focus to `main` and keeps the route. A plain `href="#main"` would resolve against
	 * `<base href="/">` and load the overview page, so the link's default action is cancelled.
	 *
	 * @param event - The click on the skip link.
	 */
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the DOM event must call preventDefault()
	protected skipToMain(event: Event): void {
		event.preventDefault();
		this.main().nativeElement.focus();
	}
}
