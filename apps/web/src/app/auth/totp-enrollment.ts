/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	Injector,
	input,
	output,
	resource,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import type { Translator } from '@wegweiser/shared';

import type { AuthErrorCode } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { problemText } from '#/auth/problem-text';
import { QrCodeComponent } from '#/auth/qr-code';
import { InfoHint } from '#/help/info-hint';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';

const CODE_PATTERN = /^\d{6}$/u;
const GROUP_SIZE = 4;

/**
 * Reads the shared secret from an `otpauth://` URI and sets it in groups of four, as the apps show it.
 *
 * @param uri - The URI of the authenticator setup.
 * @returns The groups separated by spaces; empty when the URI has no secret.
 */
function groupedSecret(uri: string): string {
	const secret = (URL.canParse(uri) ? new URL(uri).searchParams.get('secret') : null) ?? '';
	const groups = Array.from({ length: Math.ceil(secret.length / GROUP_SIZE) }, (_, index) =>
		secret.slice(index * GROUP_SIZE, (index + 1) * GROUP_SIZE),
	);
	return groups.join(' ');
}

/**
 * The authenticator setup: the QR code, the secret to type in by hand and the field for the first code.
 * The secret and the URI stay in this component's memory; nothing logs or stores them.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [InfoHint, ProblemAlertComponent, QrCodeComponent, TPipe],
	selector: 'app-totp-enrollment',
	styleUrl: './totp-enrollment.css',
	templateUrl: './totp-enrollment.html',
})
export class TotpEnrollmentComponent {
	private readonly actions = inject(AuthActions);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	/**
	 * `I18n.translate` as one function that stays the same, for the helpers that take a translator.
	 *
	 * @param key - The message key.
	 * @param params - The values of the message.
	 * @returns The text.
	 */
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);

	private readonly alert = viewChild(ProblemAlertComponent);
	/** Starts the setup once, when the password is known; the server returns the URI. */
	private readonly enrollment = resource({
		loader: async ({ params }) => this.actions.enableTotp(params),
		params: () => this.password(),
	});

	/** The password of the person: starting the setup asks for it. */
	public readonly password = input.required<string>();
	/** The code was confirmed: the authenticator app is set up. */
	public readonly done = output();
	/** The setup could not start, for example because the password is wrong. */
	public readonly failed = output<AuthErrorCode>();

	protected readonly busy = signal(false);
	/** Why the last confirmation failed; the text follows the language shown. */
	protected readonly failure = signal<AuthErrorCode | null>(null);
	protected readonly uri = computed(() => {
		const answer = this.enrollment.value();
		return answer?.ok === true ? answer.value.totpUri : null;
	});
	protected readonly secret = computed(() => groupedSecret(this.uri() ?? ''));
	protected readonly problem = computed(() => {
		const code = this.failure();
		return code === null ? null : problemText(code, this.translator);
	});

	public constructor() {
		effect(() => {
			const answer = this.enrollment.value();
			if (answer?.ok === false) {
				untracked(() => {
					this.failed.emit(answer.code);
				});
			}
		});
	}

	protected async confirm(event: Event, code: string): Promise<void> {
		event.preventDefault();
		const digits = code.replaceAll(/\s/gu, '');
		if (CODE_PATTERN.test(digits)) await this.submit(digits);
		else this.fail('invalid_code');
	}

	private async submit(digits: string): Promise<void> {
		if (this.busy()) return;
		this.busy.set(true);
		this.failure.set(null);
		try {
			const result = await this.actions.confirmTotp(digits);
			if (result.ok) this.done.emit();
			else this.fail(result.code);
		} finally {
			this.busy.set(false);
		}
	}

	private fail(code: AuthErrorCode): void {
		this.failure.set(code);
		afterNextRender(() => this.alert()?.focus(), { injector: this.injector });
	}
}
