/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	Injector,
	signal,
	viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { MessageKey } from '@wegweiser/shared';
import { SECOND_FACTOR_LOCKOUT } from '@wegweiser/shared';

import type { AuthErrorCode, AuthResult } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { safeRedirectTarget } from '#/auth/redirect-target';
import { SessionStore } from '#/auth/session-store';
import { SsoButtonsComponent } from '#/auth/sso-buttons';
import { SsoOptions } from '#/auth/sso-options';
import { returnedFailed } from '#/auth/sso-return';
import { WEBAUTHN_SUPPORTED } from '#/auth/webauthn-support';
import { InfoHint } from '#/help/info-hint';
import { I18n } from '#/i18n/i18n';
import { LanguageSwitch } from '#/i18n/language-switch';
import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';
import { WegLogoComponent } from '#/ui/weg-logo';
import { WordmarkComponent } from '#/ui/wordmark';

type Step = 'code' | 'credentials';
/** The answers to a code that end the pending sign-in: the page goes back to e-mail and password. */
type Restart = 'sign_in_expired' | 'too_many_codes';
type ErrorKey =
	| Restart
	| 'account_locked'
	| 'invalid_code'
	| 'invalid_credentials'
	| 'passkey'
	| 'rate_limited'
	| 'sso'
	| 'unknown';

const ERROR_KEYS: Readonly<Record<ErrorKey, MessageKey>> = {
	account_locked: 'auth.signIn.error.accountLocked',
	invalid_code: 'auth.signIn.error.invalidCode',
	invalid_credentials: 'auth.signIn.error.invalidCredentials',
	passkey: 'auth.signIn.error.passkey',
	rate_limited: 'auth.signIn.error.rateLimited',
	sign_in_expired: 'auth.signIn.error.signInExpired',
	// Every failed return from Google or Microsoft, also of a deactivated person: the text tells no one
	// whether an account exists.
	sso: 'auth.signIn.error.sso',
	too_many_codes: 'auth.signIn.error.tooManyCodes',
	unknown: 'auth.signIn.error.unknown',
};

const CODE_PATTERN = /^\d{6}$/u;

/**
 * Picks the text for a failed call. Our own codes for a wrong password or code, the rate limit and the
 * lock after too many wrong codes stay; everything else the person cannot act on is the general text.
 *
 * @param code - The code of the failed call.
 * @param own - The code of this call that has a text of its own.
 * @returns The key of the text.
 */
function errorKey(code: AuthErrorCode, own: ErrorKey): ErrorKey {
	if (code === 'rate_limited' || code === 'account_locked') return code;
	return code === own ? own : 'unknown';
}

/**
 * @param code - The code of a failed call.
 * @returns Whether it ended the pending sign-in.
 */
function isRestart(code: AuthErrorCode): code is Restart {
	return code === 'sign_in_expired' || code === 'too_many_codes';
}

/**
 * The sign-in page: passkey, or e-mail and password followed by the code of the authenticator app, or a
 * linked Google or Microsoft account.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		RouterLink,
		IconComponent,
		InfoHint,
		LanguageSwitch,
		SsoButtonsComponent,
		TPipe,
		WegLogoComponent,
		WordmarkComponent,
	],
	selector: 'app-sign-in-page',
	styleUrl: './auth-page.css',
	templateUrl: './sign-in-page.html',
})
export class SignInPage {
	private readonly actions = inject(AuthActions);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly route = inject(ActivatedRoute);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);

	private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');
	private readonly codeField = viewChild<ElementRef<HTMLInputElement>>('codeField');
	private readonly passwordField = viewChild<ElementRef<HTMLInputElement>>('password');

	protected readonly busy = signal(false);
	/** The e-mail address of the last password sign-in: it stays when the page goes back from the code. */
	protected readonly enteredEmail = signal('');
	/** The return from a failed Google or Microsoft sign-in shows its text at once. */
	protected readonly errorKey = signal<ErrorKey | null>(
		returnedFailed(this.route.snapshot.queryParamMap) ? 'sso' : null,
	);
	protected readonly passkeySupported = inject(WEBAUTHN_SUPPORTED);
	protected readonly ssoProviders = inject(SsoOptions).providers;
	protected readonly step = signal<Step>('credentials');

	/** The text of the failed attempt, in the language shown; `null` while nothing failed. */
	protected readonly errorText = computed(() => {
		const key = this.errorKey();
		return key === null
			? null
			: this.i18n.translate(ERROR_KEYS[key], { minutes: SECOND_FACTOR_LOCKOUT.minutes });
	});

	public constructor() {
		afterNextRender(() => {
			if (returnedFailed(this.route.snapshot.queryParamMap)) this.alert()?.nativeElement.focus();
		});
	}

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
		this.enteredEmail.set(email.trim());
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
			if (result.ok) return true;
			if (isRestart(result.code)) this.restart(result.code);
			else this.fail(errorKey(result.code, 'invalid_code'));
			return false;
		});
	}

	/** Goes back from the code to e-mail and password: the address stays, the password is asked again. */
	protected back(): void {
		if (this.busy()) return;
		this.step.set('credentials');
		this.errorKey.set(null);
		afterNextRender(() => this.passwordField()?.nativeElement.focus(), { injector: this.injector });
	}

	/**
	 * The pending sign-in has ended: back to e-mail and password, with the reason.
	 *
	 * @param key - Why.
	 */
	private restart(key: Restart): void {
		this.step.set('credentials');
		this.fail(key);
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
