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
import { ActivatedRoute, Router } from '@angular/router';

import { byAddress } from '#/auth/address';
import type { AuthErrorCode } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { PasswordSetupComponent } from '#/auth/password-setup';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { LINK_FAILED_TEXT, problemText } from '#/auth/problem-text';
import { SessionStore } from '#/auth/session-store';
import { SsoButtonsComponent } from '#/auth/sso-buttons';
import { SsoOptions } from '#/auth/sso-options';
import { returnedFailed } from '#/auth/sso-return';
import { WEBAUTHN_SUPPORTED } from '#/auth/webauthn-support';
import { passkeyName } from '#/ui/passkey-name';
import { WegLogoComponent } from '#/ui/weg-logo';
import { WordmarkComponent } from '#/ui/wordmark';

/**
 * The first sign-in method after an invitation: a passkey, a password with an authenticator app, or a
 * linked Google or Microsoft account. The page stands outside the shell and loads no WEG identity, so
 * its logo text is fixed.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		PasswordSetupComponent,
		ProblemAlertComponent,
		SsoButtonsComponent,
		WegLogoComponent,
		WordmarkComponent,
	],
	selector: 'app-setup-page',
	styleUrl: './auth-page.css',
	templateUrl: './setup-page.html',
})
export class SetupPage {
	private readonly actions = inject(AuthActions);
	private readonly injector = inject(Injector);
	private readonly route = inject(ActivatedRoute);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);

	private readonly alert = viewChild(ProblemAlertComponent);

	protected readonly busy = signal(false);
	/**
	 * Done at once when the setup is already complete: the page opens so only on the return from a
	 * linked Google or Microsoft account (`setupPendingGuard`).
	 */
	protected readonly finished = signal(this.session.me()?.setupComplete === true);
	protected readonly passkeySupported = inject(WEBAUTHN_SUPPORTED);
	protected readonly problem = signal<string | null>(
		returnedFailed(this.route.snapshot.queryParamMap) ? LINK_FAILED_TEXT : null,
	);
	protected readonly ssoProviders = inject(SsoOptions).providers;

	protected readonly lead = computed(() =>
		byAddress(
			{
				Sie: 'Wie möchten Sie sich künftig anmelden?',
				du: 'Wie möchtest du dich künftig anmelden?',
			},
			this.session.address(),
		),
	);
	protected readonly passkeyText = computed(() =>
		byAddress(
			{
				Sie: 'Sie melden sich mit Fingerabdruck, Gesicht oder der PIN Ihres Geräts an. Ein Passwort brauchen Sie dann nicht.',
				du: 'Du meldest dich mit Fingerabdruck, Gesicht oder der PIN deines Geräts an. Ein Passwort brauchst du dann nicht.',
			},
			this.session.address(),
		),
	);
	protected readonly ssoText = computed(() =>
		byAddress(
			{
				Sie: 'Sie melden sich mit Ihrem Google- oder Microsoft-Konto an. Die Sicherheit hängt dann an diesem Konto: Schalten Sie dort die Bestätigung in zwei Schritten ein.',
				du: 'Du meldest dich mit deinem Google- oder Microsoft-Konto an. Die Sicherheit hängt dann an diesem Konto: Schalte dort die Bestätigung in zwei Schritten ein.',
			},
			this.session.address(),
		),
	);
	protected readonly doneText = computed(() =>
		byAddress(
			{ Sie: 'Ihr Zugang ist eingerichtet.', du: 'Dein Zugang ist eingerichtet.' },
			this.session.address(),
		),
	);
	protected readonly secondText = computed(() =>
		byAddress(
			{
				Sie: 'Mit einem zweiten Zugang, zum Beispiel einem Passkey auf einem weiteren Gerät, kommen Sie auch hinein, wenn ein Gerät verloren geht.',
				du: 'Mit einem zweiten Zugang, zum Beispiel einem Passkey auf einem weiteren Gerät, kommst du auch hinein, wenn ein Gerät verloren geht.',
			},
			this.session.address(),
		),
	);

	protected async addPasskey(): Promise<void> {
		if (this.busy()) return;
		this.busy.set(true);
		this.problem.set(null);
		try {
			const result = await this.actions.addPasskey(passkeyName(new Date()));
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
		this.problem.set(problemText(code));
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
