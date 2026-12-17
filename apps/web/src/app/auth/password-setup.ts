/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	Injector,
	input,
	output,
	signal,
	viewChild,
} from '@angular/core';
import { createPasswordRequestSchema } from '@wegweiser/shared';

import { byAddress } from '#/auth/address';
import type { AuthErrorCode } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { problemText, setupProblemText } from '#/auth/problem-text';
import { SessionStore } from '#/auth/session-store';
import { TotpEnrollmentComponent } from '#/auth/totp-enrollment';
import { IconComponent } from '#/ui/icon';

type Step = 'code' | 'password';

/** Upper bound of the password the API accepts (`createPasswordRequestSchema`). */
const MAX_PASSWORD_LENGTH = 128;

/**
 * The sign-in method "password and authenticator app", the same steps on the setup page and in the
 * security settings: choose a password, then set up the app. A person who set a password and left before
 * the app step (`methods.password` without `methods.totp`) only types the password again.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, ProblemAlertComponent, TotpEnrollmentComponent],
	selector: 'app-password-setup',
	styleUrl: './password-setup.css',
	templateUrl: './password-setup.html',
})
export class PasswordSetupComponent {
	private readonly actions = inject(AuthActions);
	private readonly injector = inject(Injector);
	private readonly session = inject(SessionStore);

	private readonly alert = viewChild(ProblemAlertComponent);
	private readonly firstField = viewChild<ElementRef<HTMLInputElement>>('firstField');
	private readonly repeatField = viewChild<ElementRef<HTMLInputElement>>('repeatField');

	/** Where the steps run: the setup page has texts of its own for a session older than a day. */
	public readonly context = input<'security' | 'setup'>('security');
	/** The authenticator app is set up: the method is complete. */
	public readonly done = output();

	protected readonly busy = signal(false);
	protected readonly maxLength = MAX_PASSWORD_LENGTH;
	protected readonly mismatch = signal(false);
	protected readonly password = signal('');
	protected readonly problem = signal<string | null>(null);
	protected readonly step = signal<Step>('password');
	protected readonly tooShort = signal(false);

	/** A password exists but the app is not set up yet. */
	protected readonly resume = computed(() => {
		const methods = this.session.me()?.methods;
		return methods?.password === true && !methods.totp;
	});
	protected readonly hint = computed(() =>
		byAddress(
			{
				Sie: 'Dafür brauchen Sie eine Authenticator-App auf dem Handy, zum Beispiel die von Google oder Microsoft.',
				du: 'Dafür brauchst du eine Authenticator-App auf dem Handy, zum Beispiel die von Google oder Microsoft.',
			},
			this.session.address(),
		),
	);

	protected async create(event: Event, password: string, repeat: string): Promise<void> {
		event.preventDefault();
		this.problem.set(null);
		this.tooShort.set(!createPasswordRequestSchema.safeParse({ password }).success);
		this.mismatch.set(password !== repeat);
		if (this.tooShort()) this.focusAfterRender(this.firstField);
		else if (this.mismatch()) this.focusAfterRender(this.repeatField);
		else await this.submitNew(password);
	}

	private async submitNew(password: string): Promise<void> {
		if (this.busy()) return;
		this.busy.set(true);
		try {
			const result = await this.actions.createPassword(password);
			await (result.ok ? this.continueToCode(password) : this.fail(result.code));
		} finally {
			this.busy.set(false);
		}
	}

	/**
	 * The store learns that a password exists, so a failed app setup returns to the resume form.
	 *
	 * @param password - The password just created.
	 */
	private async continueToCode(password: string): Promise<void> {
		await this.session.refresh();
		this.password.set(password);
		this.step.set('code');
	}

	protected submitResume(event: Event, password: string): void {
		event.preventDefault();
		if (password === '') {
			this.problem.set(problemText('invalid_credentials'));
			this.focusAfterRender(this.alert);
			return;
		}
		this.problem.set(null);
		this.password.set(password);
		this.step.set('code');
	}

	/**
	 * The app setup could not start. Back on the password step; a password the person must retype is
	 * forgotten.
	 *
	 * @param code - Why it failed.
	 */
	protected async enrollmentFailed(code: AuthErrorCode): Promise<void> {
		this.password.set('');
		this.step.set('password');
		await this.fail(code);
	}

	private async fail(code: AuthErrorCode): Promise<void> {
		if (code === 'password_exists') await this.session.refresh();
		this.problem.set(
			this.context() === 'setup'
				? setupProblemText(code, this.session.me()?.methods.password === true)
				: problemText(code),
		);
		this.focusAfterRender(this.alert);
	}

	private focusAfterRender(
		target: () => ElementRef<HTMLElement> | ProblemAlertComponent | undefined,
	): void {
		afterNextRender(
			() => {
				const element = target();
				if (element instanceof ProblemAlertComponent) element.focus();
				else element?.nativeElement.focus();
			},
			{ injector: this.injector },
		);
	}
}
