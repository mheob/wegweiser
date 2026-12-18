import {
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	inject,
	viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { SessionStore } from '#/auth/session-store';
import { TPipe } from '#/i18n/t-pipe';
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
		TPipe,
		WegLogoComponent,
		WordmarkComponent,
	],
	selector: 'app-shell',
	styleUrl: './shell.css',
	templateUrl: './shell.html',
})
export class Shell {
	protected readonly identity = inject(WegIdentity).identity;
	protected readonly session = inject(SessionStore);
	/** Only the items the person may use. */
	protected readonly navItems = computed(() =>
		NAV_ITEMS.filter((item) => item.permission === undefined || this.session.can(item.permission)),
	);
	protected readonly version = inject(AppVersion).version;

	private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

	protected async signOut(): Promise<void> {
		await this.session.signOut();
	}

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
