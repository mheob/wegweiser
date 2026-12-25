/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import type { ElementRef } from '@angular/core';
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	Injector,
	resource,
	signal,
	viewChild,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { Locale, MessageKey, SsoProvider, Translator } from '@wegweiser/shared';
import { createPasswordRequestSchema, formatBerlinDate } from '@wegweiser/shared';

import type { AuthErrorCode } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { PasswordSetupComponent } from '#/auth/password-setup';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import type { Problem } from '#/auth/problem-text';
import { LINK_FAILED, problemText } from '#/auth/problem-text';
import { SessionStore } from '#/auth/session-store';
import { SSO_PROVIDER_NAMES, SsoButtonsComponent } from '#/auth/sso-buttons';
import { SsoOptions } from '#/auth/sso-options';
import { returnedFailed, returnedLinked } from '#/auth/sso-return';
import { InfoHint } from '#/help/info-hint';
import { I18n } from '#/i18n/i18n';
import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';
import { passkeyName } from '#/ui/passkey-name';

interface PasskeyEntry {
	readonly createdAt: Date;
	readonly id: string;
}

/** A passkey as the list shows it. */
interface PasskeyRow extends PasskeyEntry {
	/** The day it was made, in Berlin time and the language shown. */
	readonly created: string;
	readonly name: string;
}

/**
 * A passkey of the list with its name and its day in Berlin time, both from the day it was made.
 *
 * @param passkey - The passkey.
 * @param t - The translator of the language shown, for the name.
 * @param locale - The language shown; it decides how the day is written.
 * @returns The row.
 */
function toRow(passkey: PasskeyEntry, t: Translator, locale: Locale): PasskeyRow {
	return {
		created: formatBerlinDate(passkey.createdAt, locale),
		createdAt: passkey.createdAt,
		id: passkey.id,
		name: passkeyName(passkey.createdAt, t, locale),
	};
}

/** The sign-in methods of the person: passkeys, password with app, linked accounts. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		IconComponent,
		InfoHint,
		PasswordSetupComponent,
		ProblemAlertComponent,
		SsoButtonsComponent,
		TPipe,
	],
	selector: 'app-security-page',
	styleUrl: './security-page.css',
	templateUrl: './security-page.html',
})
export class SecurityPage {
	private readonly actions = inject(AuthActions);
	private readonly i18n = inject(I18n);
	private readonly injector = inject(Injector);
	private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
	private readonly session = inject(SessionStore);
	/**
	 * `I18n.translate` as one function that stays the same, for the helpers that take a translator.
	 *
	 * @param key - The message key.
	 * @param params - The values of the message.
	 * @returns The text.
	 */
	private readonly translator: Translator = (key, params) => this.i18n.translate(key, params);
	private readonly ssoProviders = inject(SsoOptions).providers;

	private readonly passkeyList = resource({ loader: async () => this.actions.listPasskeys() });
	private readonly dialogAlert = viewChild<ProblemAlertComponent>('dialogAlert');
	private readonly pageAlert = viewChild<ProblemAlertComponent>('pageAlert');
	private readonly passkeyDialog =
		viewChild.required<ElementRef<HTMLDialogElement>>('passkeyDialog');
	private readonly passwordDialog =
		viewChild.required<ElementRef<HTMLDialogElement>>('passwordDialog');
	private readonly removePasswordField =
		viewChild<ElementRef<HTMLInputElement>>('removePasswordField');
	private readonly statusRegion = viewChild.required<ElementRef<HTMLElement>>('statusRegion');

	protected readonly busy = signal(false);
	protected readonly changeOpen = signal(false);
	protected readonly currentFailure = signal<AuthErrorCode | null>(null);
	protected readonly dialogFailure = signal<AuthErrorCode | null>(null);
	protected readonly newTooShort = signal(false);
	protected readonly passkeyToRemove = signal<PasskeyRow | null>(null);
	/**
	 * Why the page shows an alert. The return from a failed link of a Google or Microsoft account shows
	 * its text at once.
	 */
	protected readonly failure = signal<Problem | null>(
		returnedFailed(this.query) ? LINK_FAILED : null,
	);
	protected readonly providerNames = SSO_PROVIDER_NAMES;
	protected readonly setupOpen = signal(false);
	/** The message of the success banner; a key, so the text follows a language switch. */
	protected readonly status = signal<MessageKey | null>(null);

	/** The person's linked Google and Microsoft accounts. */
	protected readonly linkedSso = computed<readonly SsoProvider[]>(
		() => this.session.me()?.methods.sso ?? [],
	);
	/** The configured providers the person has not linked yet. */
	protected readonly unlinkedSso = computed(() =>
		this.ssoProviders().filter((provider) => !this.linkedSso().includes(provider)),
	);
	/** Shown while a provider is configured, or an account is linked that can still be unlinked. */
	protected readonly ssoSection = computed(
		() => this.ssoProviders().length > 0 || this.linkedSso().length > 0,
	);

	/** Password and app are both set up: only then the method counts for the sign-in. */
	protected readonly passwordSetUp = computed(() => {
		const methods = this.session.me()?.methods;
		return methods !== undefined && methods.password && methods.totp;
	});
	/** The person depends on one method: a lost device would lock them out. */
	protected readonly onlyOneMethod = computed(() => {
		const methods = this.session.me()?.methods;
		if (methods === undefined) return false;
		const count =
			methods.passkeys + (methods.password && methods.totp ? 1 : 0) + methods.sso.length;
		return count === 1;
	});
	/** The passkeys of the person; `null` while loading and when the list failed. */
	protected readonly passkeys = computed<readonly PasskeyRow[] | null>(() => {
		const answer = this.passkeyList.value();
		return answer?.ok === true
			? answer.value.map((passkey) => toRow(passkey, this.translator, this.i18n.locale()))
			: null;
	});
	protected readonly listProblem = computed(() => {
		const answer = this.passkeyList.value();
		return answer !== undefined && !answer.ok ? problemText(answer.code, this.translator) : null;
	});
	/** The text of the alert at the top, in the language shown. */
	protected readonly problem = computed(() => {
		const failure = this.failure();
		return failure === null ? null : problemText(failure, this.translator);
	});
	/** The text under the field of the current password, in the language shown. */
	protected readonly currentProblem = computed(() => {
		const failure = this.currentFailure();
		return failure === null ? null : problemText(failure, this.translator);
	});
	/** The text in the dialog that removes the password, in the language shown. */
	protected readonly dialogProblem = computed(() => {
		const failure = this.dialogFailure();
		return failure === null ? null : problemText(failure, this.translator);
	});

	public constructor() {
		// The return from Google or Microsoft: the region has to be there before its text.
		afterNextRender(() => {
			if (returnedLinked(this.query)) this.showStatus('security.status.linked');
			if (returnedFailed(this.query)) this.pageAlert()?.focus();
		});
	}

	/** The person's state changed: the store and the list learn it. */
	private async reload(): Promise<void> {
		this.passkeyList.reload();
		await this.session.refresh();
	}

	protected async addPasskey(): Promise<void> {
		await this.run(async () => {
			const result = await this.actions.addPasskey();
			if (!result.ok) {
				this.showProblem(result.code);
				return;
			}
			await this.reload();
			this.showStatus('security.status.passkeyAdded');
		});
	}

	protected askRemovePasskey(passkey: PasskeyRow): void {
		this.passkeyToRemove.set(passkey);
		this.openWhenRendered(this.passkeyDialog().nativeElement);
	}

	protected async removePasskey(): Promise<void> {
		const passkey = this.passkeyToRemove();
		if (passkey === null) return;
		await this.run(async () => {
			const result = await this.actions.deletePasskey(passkey.id);
			this.passkeyDialog().nativeElement.close();
			if (!result.ok) {
				this.showProblem(result.code);
				return;
			}
			await this.reload();
			this.showStatus('security.status.passkeyRemoved');
		});
	}

	protected async finishSetup(): Promise<void> {
		this.setupOpen.set(false);
		await this.reload();
		this.showStatus('security.status.passwordSetUp');
	}

	protected async changePassword(event: Event, current: string, next: string): Promise<void> {
		event.preventDefault();
		this.currentFailure.set(current === '' ? 'invalid_credentials' : null);
		this.newTooShort.set(!createPasswordRequestSchema.safeParse({ password: next }).success);
		if (current === '' || this.newTooShort()) return;
		await this.run(async () => {
			const result = await this.actions.changePassword(current, next);
			if (!result.ok) {
				if (result.code === 'invalid_credentials') this.currentFailure.set(result.code);
				else this.showProblem(result.code);
				return;
			}
			this.changeOpen.set(false);
			this.showStatus('security.status.passwordChanged');
		});
	}

	protected askRemovePassword(): void {
		this.dialogFailure.set(null);
		const field = this.removePasswordField();
		if (field !== undefined) field.nativeElement.value = '';
		this.openWhenRendered(this.passwordDialog().nativeElement);
	}

	protected async removePassword(event: Event, password: string): Promise<void> {
		event.preventDefault();
		if (password === '') {
			this.showDialogProblem('invalid_credentials');
			return;
		}
		await this.run(async () => {
			const result = await this.actions.disableTotp(password);
			if (!result.ok && result.code === 'invalid_credentials') {
				this.showDialogProblem(result.code);
				return;
			}
			this.passwordDialog().nativeElement.close();
			if (!result.ok) {
				this.showProblem(result.code);
				return;
			}
			await this.reload();
			this.showStatus('security.status.passwordRemoved');
		});
	}

	protected async unlinkSso(provider: SsoProvider): Promise<void> {
		await this.run(async () => {
			const result = await this.actions.unlinkSocial(provider);
			if (!result.ok) {
				this.showProblem(result.code);
				return;
			}
			await this.reload();
			this.showStatus('security.status.unlinked');
		});
	}

	/**
	 * Shows why linking could not start, such as a session older than a day.
	 *
	 * @param code - The code of the failed call.
	 */
	protected linkFailed(code: AuthErrorCode): void {
		this.status.set(null);
		this.showProblem(code);
	}

	protected async revokeOthers(): Promise<void> {
		await this.run(async () => {
			const result = await this.actions.revokeOtherSessions();
			if (result.ok) this.showStatus('security.status.revokedOthers');
			else this.showProblem(result.code);
		});
	}

	/**
	 * Runs one action at a time and clears the messages of the one before.
	 *
	 * @param action - The action.
	 */
	private async run(action: () => Promise<void>): Promise<void> {
		if (this.busy()) return;
		this.busy.set(true);
		this.failure.set(null);
		this.status.set(null);
		try {
			await action();
		} finally {
			this.busy.set(false);
		}
	}

	/**
	 * Opens a dialog after its content rendered, so a screen reader reads the text of this opening.
	 *
	 * @param dialog - The dialog.
	 */
	private openWhenRendered(dialog: HTMLDialogElement): void {
		afterNextRender(
			() => {
				dialog.showModal();
			},
			{ injector: this.injector },
		);
	}

	/**
	 * Shows the result of an action and moves the focus to it: the control the person used may be gone.
	 *
	 * @param key - The message.
	 */
	private showStatus(key: MessageKey): void {
		this.status.set(key);
		afterNextRender(
			() => {
				this.statusRegion().nativeElement.focus();
			},
			{ injector: this.injector },
		);
	}

	private showDialogProblem(code: AuthErrorCode): void {
		this.dialogFailure.set(code);
		afterNextRender(() => this.dialogAlert()?.focus(), { injector: this.injector });
	}

	private showProblem(code: AuthErrorCode): void {
		this.failure.set(code);
		afterNextRender(() => this.pageAlert()?.focus(), { injector: this.injector });
	}
}
