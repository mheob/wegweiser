/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	inject,
	Injector,
	signal,
	viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import type { AuthErrorCode, AuthResult } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { safeRedirectTarget } from '#/auth/redirect-target';
import { SessionStore } from '#/auth/session-store';
import { SsoButtonsComponent } from '#/auth/sso-buttons';
import { SsoOptions } from '#/auth/sso-options';
import { returnedFailed } from '#/auth/sso-return';
import { WEBAUTHN_SUPPORTED } from '#/auth/webauthn-support';
import { IconComponent } from '#/ui/icon';
import { WegLogoComponent } from '#/ui/weg-logo';
import { WordmarkComponent } from '#/ui/wordmark';

type Step = 'code' | 'credentials';
type ErrorKey =
	| 'invalid_code'
	| 'invalid_credentials'
	| 'passkey'
	| 'rate_limited'
	| 'sso'
	| 'unknown';

const ERROR_TEXTS: Readonly<Record<ErrorKey, string>> = {
	invalid_code: 'Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.',
	invalid_credentials: 'E-Mail-Adresse oder Passwort stimmen nicht.',
	passkey:
		'Die Anmeldung mit dem Passkey hat nicht geklappt. Bitte noch einmal versuchen oder E-Mail und Passwort nutzen.',
	rate_limited: 'Zu viele Versuche. Bitte in einer Minute noch einmal versuchen.',
	// Every failed return from Google or Microsoft, also of a deactivated person: the text tells no one
	// whether an account exists.
	sso: 'Dieses Konto ist mit keinem Zugang verknüpft. Ein Google- oder Microsoft-Konto lässt sich erst nach der Einrichtung über den Einladungslink verwenden.',
	unknown: 'Die Anmeldung hat nicht geklappt. Bitte später noch einmal versuchen.',
};

const CODE_PATTERN = /^\d{6}$/u;

/**
 * Picks the text for a failed call. Our own codes for a wrong password or code stay; everything else
 * the person cannot act on is the general text.
 *
 * @param code - The code of the failed call.
 * @param own - The code of this call that has a text of its own.
 * @returns The key of the text.
 */
function errorKey(code: AuthErrorCode, own: ErrorKey): ErrorKey {
	if (code === 'rate_limited') return 'rate_limited';
	return code === own ? own : 'unknown';
}

/**
 * The sign-in page: passkey, or e-mail and password followed by the code of the authenticator app, or a
 * linked Google or Microsoft account.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, SsoButtonsComponent, WegLogoComponent, WordmarkComponent],
	selector: 'app-sign-in-page',
	styleUrl: './auth-page.css',
	templateUrl: './sign-in-page.html',
})
export class SignInPage {
	private readonly actions = inject(AuthActions);
	private readonly injector = inject(Injector);
	private readonly route = inject(ActivatedRoute);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);

	private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');
	private readonly codeField = viewChild<ElementRef<HTMLInputElement>>('codeField');

	protected readonly busy = signal(false);
	/** The return from a failed Google or Microsoft sign-in shows its text at once. */
	protected readonly errorKey = signal<ErrorKey | null>(
		returnedFailed(this.route.snapshot.queryParamMap) ? 'sso' : null,
	);
	protected readonly passkeySupported = inject(WEBAUTHN_SUPPORTED);
	protected readonly ssoProviders = inject(SsoOptions).providers;
	protected readonly step = signal<Step>('credentials');
	protected readonly texts = ERROR_TEXTS;

	protected async signInWithPasskey(): Promise<void> {
		await this.run(async () => {
			const result = await this.actions.signInPasskey();
			if (!result.ok) this.fail(result.code === 'rate_limited' ? 'rate_limited' : 'passkey');
			return result.ok;
		});
	}

	/**
	 * Shows why a Google or Microsoft sign-in could not start.
	 *
	 * @param code - The code of the failed call.
	 */
	protected ssoFailed(code: AuthErrorCode): void {
		this.fail(code === 'rate_limited' ? 'rate_limited' : 'unknown');
	}

	protected async submitCredentials(event: Event, email: string, password: string): Promise<void> {
		event.preventDefault();
		if (email.trim() === '' || password === '') {
			this.fail('invalid_credentials');
			return;
		}
		await this.run(async () => {
			const result = await this.actions.signInPassword(email.trim(), password);
			if (!result.ok) {
				this.fail(errorKey(result.code, 'invalid_credentials'));
				return false;
			}
			if (result.value === 'totp') {
				this.step.set('code');
				this.errorKey.set(null);
				afterNextRender(() => this.codeField()?.nativeElement.focus(), { injector: this.injector });
				return false;
			}
			return true;
		});
	}

	protected async submitCode(event: Event, code: string): Promise<void> {
		event.preventDefault();
		const digits = code.replaceAll(/\s/gu, '');
		if (!CODE_PATTERN.test(digits)) {
			this.fail('invalid_code');
			return;
		}
		await this.run(async () => {
			const result: AuthResult = await this.actions.verifyTotp(digits);
			if (!result.ok) this.fail(errorKey(result.code, 'invalid_code'));
			return result.ok;
		});
	}

	/**
	 * Runs one attempt once at a time. When it reports success, the store loads the person before the
	 * page navigates, or the next guard would decide on the old state.
	 *
	 * @param attempt - Does the call; resolves `true` on a finished sign-in.
	 */
	private async run(attempt: () => Promise<boolean>): Promise<void> {
		if (this.busy()) return;
		this.busy.set(true);
		this.errorKey.set(null);
		try {
			if (await attempt()) {
				await this.session.refresh();
				await this.router.navigateByUrl(
					safeRedirectTarget(this.route.snapshot.queryParamMap.get('ziel')),
				);
			}
		} finally {
			this.busy.set(false);
		}
	}

	private fail(key: ErrorKey): void {
		this.errorKey.set(key);
		afterNextRender(() => this.alert()?.nativeElement.focus(), { injector: this.injector });
	}
}
