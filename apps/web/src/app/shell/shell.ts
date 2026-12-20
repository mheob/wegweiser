import { DOCUMENT } from '@angular/common';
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
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { Introduction } from '#/introduction/introduction';
import type { WelcomeDialog } from '#/introduction/welcome-dialog';
import { EffectiveTheme } from '#/settings/effective-theme';
import { SettingsStore } from '#/settings/settings-store';
import { NAV_GROUPS, tabItems, visibleGroups } from '#/shell/nav-items';
import { IconComponent } from '#/ui/icon';
import { initials } from '#/ui/person-name';
import { WegLogoComponent } from '#/ui/weg-logo';
import { WordmarkComponent } from '#/ui/wordmark';

/**
 * Loads the welcome dialog's code on first need, so it stays out of the initial bundle (the `@defer`
 * runtime would cost more than the dialog).
 *
 * @returns The dialog, or `null` when its code does not load: the introduction is not essential, so
 *   the person comes back to it at the next visit, and the help overview can open it too.
 */
async function loadWelcomeDialog(): Promise<Type<WelcomeDialog> | null> {
	try {
		const loaded = await import('#/introduction/welcome-dialog');
		return loaded.WelcomeDialog;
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
	private readonly document = inject(DOCUMENT);
	private readonly i18n = inject(I18n);
	protected readonly introduction = inject(Introduction);
	protected readonly session = inject(SessionStore);
	protected readonly settings = inject(SettingsStore);
	protected readonly dark = inject(EffectiveTheme).dark;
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
	private introductionDialog: ComponentRef<WelcomeDialog> | null = null;
	private destroyed = false;

	public constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
			this.removeIntroduction();
		});
		effect(() => {
			const visible = this.introduction.visible();
			untracked(() => {
				// oxlint-disable-next-line eslint/no-void -- fire and forget: the introduction is not essential
				if (visible) void this.showIntroduction();
				else this.removeIntroduction();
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
	 * Loads the welcome dialog on first need, so its code stays out of the initial bundle (the
	 * `@defer` runtime would cost more than the dialog), and shows it.
	 */
	private async showIntroduction(): Promise<void> {
		const dialog = await loadWelcomeDialog();
		// The person may have left this frame while the code loaded.
		if (dialog === null || this.destroyed) return;
		if (this.introductionDialog !== null || !this.introduction.visible()) return;
		const created = this.container.createComponent(dialog);
		created.setInput('steps', this.introduction.steps());
		created.instance.closed.subscribe(() => {
			// oxlint-disable-next-line eslint/no-void -- an output handler cannot wait for the answer
			void this.closeIntroduction();
		});
		this.introductionDialog = created;
	}

	private removeIntroduction(): void {
		this.introductionDialog?.destroy();
		this.introductionDialog = null;
	}

	/**
	 * The welcome dialog was closed. After the automatic showing nothing has the focus (the dialog had
	 * no opener), so it goes to `main`; after a reopen the browser has already returned it to the button.
	 */
	protected async closeIntroduction(): Promise<void> {
		const active = this.document.activeElement;
		if (active === null || active === this.document.body) this.main().nativeElement.focus();
		await this.introduction.close();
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
