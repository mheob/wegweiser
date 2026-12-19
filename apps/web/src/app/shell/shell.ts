import {
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	inject,
	viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { roleLabelKey } from '@wegweiser/shared';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { SessionStore } from '#/auth/session-store';
import { TPipe } from '#/i18n/t-pipe';
import { SettingsStore } from '#/settings/settings-store';
import { NAV_GROUPS, tabItems, visibleGroups } from '#/shell/nav-items';
import { IconComponent } from '#/ui/icon';
import { initials } from '#/ui/person-name';
import { WegLogoComponent } from '#/ui/weg-logo';
import { WordmarkComponent } from '#/ui/wordmark';

/** The frame of every page: skip link, sidebar, top bar, content, footer and tab bar. */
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
	protected readonly settings = inject(SettingsStore);
	protected readonly version = inject(AppVersion).version;

	/** The groups with the entries the person may use. */
	protected readonly groups = computed(() =>
		visibleGroups(NAV_GROUPS, (permission) => this.session.can(permission)),
	);
	/** The entries of the tab bar below 960 px. */
	protected readonly tabs = computed(() => tabItems(this.groups()));
	protected readonly collapsed = computed(() => this.settings.sidebar() === 'collapsed');
	/** The initials of the signed-in person for the avatar. */
	protected readonly initials = computed(() => initials(this.session.me()?.name ?? ''));
	/** The message keys of the person's roles, in the order the server lists them. */
	protected readonly roleKeys = computed(() =>
		(this.session.me()?.roles ?? []).map((role) => roleLabelKey(role)),
	);

	private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

	protected toggleSidebar(): void {
		this.settings.setSidebar(this.collapsed() ? 'expanded' : 'collapsed');
	}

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
