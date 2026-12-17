import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import type { SsoProvider } from '@wegweiser/shared';

import type { AuthErrorCode } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';

/** `sign-in` on the sign-in page; `link` in a session, on the setup and the security page. */
type SsoMode = 'link' | 'sign-in';

/** The names of the providers, as the pages show them. */
const SSO_PROVIDER_NAMES: Readonly<Record<SsoProvider, string>> = {
	google: 'Google',
	microsoft: 'Microsoft',
};

const LABELS: Readonly<Record<SsoMode, Readonly<Record<SsoProvider, string>>>> = {
	link: { google: 'Google-Konto verknüpfen', microsoft: 'Microsoft-Konto verknüpfen' },
	'sign-in': { google: 'Mit Google anmelden', microsoft: 'Mit Microsoft anmelden' },
};

/**
 * One button per SSO provider: sign in with a linked account, or link an account. Text buttons only:
 * the providers' logos would be brand assets from outside. On success the browser leaves for the
 * provider, so the buttons stay busy; a failure before that is passed to the page (`failed`), which
 * shows it.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	selector: 'app-sso-buttons',
	templateUrl: './sso-buttons.html',
})
class SsoButtonsComponent {
	private readonly actions = inject(AuthActions);

	public readonly providers = input.required<readonly SsoProvider[]>();
	public readonly mode = input.required<SsoMode>();
	/** The page a link returns to; only for `link`. */
	public readonly callbackPath = input('/');
	public readonly failed = output<AuthErrorCode>();

	protected readonly busy = signal(false);

	protected label(provider: SsoProvider): string {
		return LABELS[this.mode()][provider];
	}

	protected async start(provider: SsoProvider): Promise<void> {
		if (this.busy()) return;
		this.busy.set(true);
		const result =
			this.mode() === 'sign-in'
				? await this.actions.signInSocial(provider)
				: await this.actions.linkSocial(provider, this.callbackPath());
		if (result.ok) return;
		this.busy.set(false);
		this.failed.emit(result.code);
	}
}

export { SSO_PROVIDER_NAMES, SsoButtonsComponent };
export type { SsoMode };
