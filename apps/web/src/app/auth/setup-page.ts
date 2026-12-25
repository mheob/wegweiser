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
import type { Translator } from '@wegweiser/shared';

import type { AuthErrorCode } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { PasswordSetupComponent } from '#/auth/password-setup';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import type { Problem } from '#/auth/problem-text';
import { LINK_FAILED, setupProblemText } from '#/auth/problem-text';
import { SessionStore } from '#/auth/session-store';
import { SsoButtonsComponent } from '#/auth/sso-buttons';
import { SsoOptions } from '#/auth/sso-options';
import { returnedFailed, returnedLinked } from '#/auth/sso-return';
import { WEBAUTHN_SUPPORTED } from '#/auth/webauthn-support';
import { InfoHint } from '#/help/info-hint';
import { I18n } from '#/i18n/i18n';
import { LanguageSwitch } from '#/i18n/language-switch';
import { TPipe } from '#/i18n/t-pipe';
import { WegLogoComponent } from '#/ui/weg-logo';
import { WordmarkComponent } from '#/ui/wordmark';

/** A failed call or return, with whether the person had a password when it failed. */
interface Failure {
	readonly hasPassword: boolean;
	readonly problem: Problem;
}

/**
 * The first sign-in method after an invitation: a passkey, a password with an authenticator app, or a
 * linked Google or Microsoft account. The page stands outside the shell and loads no WEG identity, so
 * its logo text is fixed.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		RouterLink,
		InfoHint,
		LanguageSwitch,
		PasswordSetupComponent,
		ProblemAlertComponent,
		SsoButtonsComponent,
		TPipe,
		WegLogoComponent,
		WordmarkComponent,
	],
	selector: 'app-setup-page',
	styleUrl: './auth-page.css',
	templateUrl: './setup-page.html',
})
export class SetupPage {
	private readonly actions = inject(AuthActions);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly route = inject(ActivatedRoute);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);
	/**
	 * `I18n.translate` as one function that stays the same, for the helpers that take a translator.
	 *
	 * @param key - The message key.
	 * @param params - The values of the message.
	 * @returns The text.
	 */
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	private readonly alert = viewChild(ProblemAlertComponent);
	private readonly doneHeading = viewChild<ElementRef<HTMLElement>>('doneHeading');

	protected readonly busy = signal(false);
	/**
	 * Done at once when the setup is already complete: the page opens so only on the return from a
	 * linked Google or Microsoft account (`setupPendingGuard`).
	 */
	protected readonly finished = signal(this.session.me()?.setupComplete === true);
	protected readonly passkeySupported = inject(WEBAUTHN_SUPPORTED);
	/**
	 * Why the page shows an alert, and whether the person had a password then; the text follows the
	 * language shown.
	 */
	protected readonly failure = signal<Failure | null>(
		returnedFailed(this.route.snapshot.queryParamMap)
			? { hasPassword: false, problem: LINK_FAILED }
			: null,
	);
	protected readonly ssoProviders = inject(SsoOptions).providers;

	protected readonly problem = computed(() => {
		const failure = this.failure();
		return failure === null
			? null
			: setupProblemText(failure.problem, failure.hasPassword, this.translator);
	});

	public constructor() {
		// The return from Google or Microsoft lands on its result.
		afterNextRender(() => {
			const query = this.route.snapshot.queryParamMap;
			if (returnedFailed(query)) this.alert()?.focus();
			if (returnedLinked(query)) this.doneHeading()?.nativeElement.focus();
		});
	}

	protected async addPasskey(): Promise<void> {
		if (this.busy()) return;
		this.busy.set(true);
		this.failure.set(null);
		try {
			const result = await this.actions.addPasskey();
			if (result.ok) this.finished.set(true);
			else this.showProblem(result.code);
		} finally {
			this.busy.set(false);
		}
	}

	/**
	 * Shows a failed call, also one of the Google and Microsoft buttons, and moves the focus to it.
	 *
	 * @param code - The code of the failed call.
	 */
	protected showProblem(code: AuthErrorCode): void {
		this.failure.set({ hasPassword: this.session.me()?.methods.password === true, problem: code });
		afterNextRender(() => this.alert()?.focus(), { injector: this.injector });
	}

	protected finish(): void {
		this.finished.set(true);
	}

	/**
	 * Leaves the page. The store loads the person first: the guards decide on its state, and the setup
	 * is complete only now.
	 *
	 * @param url - Where to go.
	 */
	protected async leave(url: string): Promise<void> {
		await this.session.refresh();
		await this.router.navigateByUrl(url);
	}
}
