import {
	ChangeDetectionStrategy,
	Component,
	computed,
	type ComponentRef,
	DestroyRef,
	effect,
	type ElementRef,
	inject,
	type Type,
	untracked,
	ViewContainerRef,
	viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { roleLabelKey } from '@wegweiser/shared';

import { AppVersion } from '#/api/app-version';
import { WegIdentity } from '#/api/weg-identity';
import { SessionStore } from '#/auth/session-store';
import { SignOut } from '#/auth/sign-out';
import { SignOutDialog } from '#/auth/sign-out-dialog';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { EffectiveTheme } from '#/settings/effective-theme';
import { SettingsStore } from '#/settings/settings-store';
import { NAV_GROUPS, tabItems, visibleGroups } from '#/shell/nav-items';
import { Tour } from '#/tour/tour';
import type { TourPopover } from '#/tour/tour-popover';
import { IconComponent } from '#/ui/icon';
import { initials } from '#/ui/person-name';
import { WegLogoComponent } from '#/ui/weg-logo';
import { WordmarkComponent } from '#/ui/wordmark';

/**
 * Loads the guided tour's code on first need, so it stays out of the initial bundle (the `@defer`
 * runtime would cost more than the tour).
 *
 * @returns The popover, or `null` when its code does not load: the tour is not essential, so the
 *   person comes back to it at the next visit, and the help overview can start it too.
 */
async function loadTourPopover(): Promise<Type<TourPopover> | null> {
	try {
		const loaded = await import('#/tour/tour-popover');
		return loaded.TourPopover;
	} catch {
		return null;
	}
}

/** The frame of every page: skip link, sidebar, top bar, content, footer and tab bar. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		IconComponent,
		RouterLink,
		RouterLinkActive,
		RouterOutlet,
		SignOutDialog,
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
	private readonly i18n = inject(I18n);
	protected readonly session = inject(SessionStore);
	protected readonly settings = inject(SettingsStore);
	protected readonly dark = inject(EffectiveTheme).dark;
	protected readonly version = inject(AppVersion).version;
	protected readonly leaving = inject(SignOut);
	private readonly tour = inject(Tour);

	/** The groups with the entries the person may use. */
	protected readonly groups = computed(() =>
		visibleGroups(NAV_GROUPS, (permission) => this.session.can(permission)),
	);
	/** The entries of the tab bar below 960 px. */
	protected readonly tabs = computed(() => tabItems(this.groups()));
	protected readonly collapsed = computed(() => this.settings.sidebar() === 'collapsed');
	/** The initials of the signed-in person for the avatar. */
	protected readonly initials = computed(() => initials(this.session.me()?.name ?? ''));
	/** Whether the large text size is on. */
	protected readonly largeText = computed(() => this.settings.textSize() === 'large');
	/** The person's roles in the language shown, in the order the server lists them. */
	protected readonly roleLine = computed(() =>
		(this.session.me()?.roles ?? [])
			.map((role) => this.i18n.translate(roleLabelKey(role)))
			.join(', '),
	);

	private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
	private readonly container = inject(ViewContainerRef);
	private tourPopover: ComponentRef<TourPopover> | null = null;
	private destroyed = false;

	public constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
			this.removeTour();
		});
		effect(() => {
			const visible = this.tour.visible();
			untracked(() => {
				// oxlint-disable-next-line eslint/no-void -- fire and forget: the tour is not essential
				if (visible) void this.showTour();
				else this.removeTour();
			});
		});
	}

	protected toggleSidebar(): void {
		this.settings.setSidebar(this.collapsed() ? 'expanded' : 'collapsed');
	}

	protected toggleTextSize(): void {
		this.settings.setTextSize(this.largeText() ? 'normal' : 'large');
	}

	/** Sets an explicit theme, also while the settings follow the device: never `system`. */
	protected toggleTheme(): void {
		this.settings.setTheme(this.dark() ? 'light' : 'dark');
	}

	/**
	 * Loads the tour on first need, so its code stays out of the initial bundle, and shows it. The
	 * popover starts the tour and returns focus when it is removed.
	 */
	private async showTour(): Promise<void> {
		const popover = await loadTourPopover();
		// The person may have left this frame while the code loaded.
		if (popover === null || this.destroyed) return;
		if (this.tourPopover !== null || !this.tour.visible()) return;
		this.tourPopover = this.container.createComponent(popover);
	}

	private removeTour(): void {
		this.tourPopover?.destroy();
		this.tourPopover = null;
	}

	protected async signOut(): Promise<void> {
		await this.leaving.request();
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
