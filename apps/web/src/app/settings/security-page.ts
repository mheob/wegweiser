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
import type { SsoProvider } from '@wegweiser/shared';
import { createPasswordRequestSchema, formatBerlinDate } from '@wegweiser/shared';

import { byAddress } from '#/auth/address';
import type { AuthErrorCode } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { PasswordSetupComponent } from '#/auth/password-setup';
import { ProblemAlertComponent } from '#/auth/problem-alert';
import { LINK_FAILED_TEXT, problemText } from '#/auth/problem-text';
import { SessionStore } from '#/auth/session-store';
import { SSO_PROVIDER_NAMES, SsoButtonsComponent } from '#/auth/sso-buttons';
import { SsoOptions } from '#/auth/sso-options';
import { returnedFailed, returnedLinked } from '#/auth/sso-return';
import { I18n } from '#/i18n/i18n';
import { IconComponent } from '#/ui/icon';
import { passkeyName } from '#/ui/passkey-name';

interface PasskeyEntry {
	readonly createdAt: Date;
	readonly id: string;
}

/** A passkey as the list shows it. */
interface PasskeyRow extends PasskeyEntry {
	readonly created: string;
	readonly name: string;
}

/**
 * A passkey of the list with its name and its day in Berlin time, both from the day it was made.
 *
 * @param passkey - The passkey.
 * @param i18n - The language state, for the name.
 * @returns The row.
 */
function toRow(passkey: PasskeyEntry, i18n: I18n): PasskeyRow {
	return {
		created: formatBerlinDate(passkey.createdAt),
		createdAt: passkey.createdAt,
		id: passkey.id,
		name: passkeyName(
			passkey.createdAt,
			(key, params) => i18n.translate(key, params),
			i18n.locale(),
		),
	};
}

/** The sign-in methods of the person: passkeys, password with app, linked accounts. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, PasswordSetupComponent, ProblemAlertComponent, SsoButtonsComponent],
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
	private readonly ssoProviders = inject(SsoOptions).providers;

	private readonly passkeyList = resource({ loader: async () => this.actions.listPasskeys() });
	private readonly pageAlert = viewChild<ProblemAlertComponent>('pageAlert');
	private readonly passkeyDialog =
		viewChild.required<ElementRef<HTMLDialogElement>>('passkeyDialog');
	private readonly passwordDialog =
		viewChild.required<ElementRef<HTMLDialogElement>>('passwordDialog');
	private readonly removePasswordField =
		viewChild<ElementRef<HTMLInputElement>>('removePasswordField');

	protected readonly busy = signal(false);
	protected readonly changeOpen = signal(false);
	protected readonly currentProblem = signal<string | null>(null);
	protected readonly dialogProblem = signal<string | null>(null);
	protected readonly newTooShort = signal(false);
	protected readonly passkeyToRemove = signal<PasskeyRow | null>(null);
	/** The return from a failed link of a Google or Microsoft account shows its text at once. */
	protected readonly problem = signal<string | null>(
		returnedFailed(this.query) ? LINK_FAILED_TEXT : null,
	);
	protected readonly providerNames = SSO_PROVIDER_NAMES;
	protected readonly setupOpen = signal(false);
	protected readonly status = signal<string | null>(
		returnedLinked(this.query) ? 'Das Konto wurde verknüpft.' : null,
	);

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
	protected readonly oneMethodHint = computed(() =>
		byAddress(
			{
				Sie: 'Es ist nur ein Zugang eingerichtet. Mit einem zweiten kommen Sie auch hinein, wenn ein Gerät verloren geht.',
				du: 'Es ist nur ein Zugang eingerichtet. Mit einem zweiten kommst du auch hinein, wenn ein Gerät verloren geht.',
			},
			this.session.address(),
		),
	);
	protected readonly passkeyConsequence = computed(() =>
		byAddress(
			{
				Sie: 'Sie können sich damit danach nicht mehr anmelden.',
				du: 'Du kannst dich damit danach nicht mehr anmelden.',
			},
			this.session.address(),
		),
	);

	/** The passkeys of the person; `null` while loading and when the list failed. */
	protected readonly passkeys = computed<readonly PasskeyRow[] | null>(() => {
		const answer = this.passkeyList.value();
		return answer?.ok === true ? answer.value.map((passkey) => toRow(passkey, this.i18n)) : null;
	});
	protected readonly listProblem = computed(() => {
		const answer = this.passkeyList.value();
		return answer !== undefined && !answer.ok ? problemText(answer.code) : null;
	});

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
			this.status.set('Der Passkey wurde hinzugefügt.');
		});
	}

	protected askRemovePasskey(passkey: PasskeyRow): void {
		this.passkeyToRemove.set(passkey);
		this.passkeyDialog().nativeElement.showModal();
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
			this.status.set('Der Passkey wurde entfernt.');
		});
	}

	protected async finishSetup(): Promise<void> {
		this.setupOpen.set(false);
		await this.reload();
		this.status.set('Passwort und Authenticator-App sind eingerichtet.');
	}

	protected async changePassword(event: Event, current: string, next: string): Promise<void> {
		event.preventDefault();
		this.currentProblem.set(current === '' ? problemText('invalid_credentials') : null);
		this.newTooShort.set(!createPasswordRequestSchema.safeParse({ password: next }).success);
		if (current === '' || this.newTooShort()) return;
		await this.run(async () => {
			const result = await this.actions.changePassword(current, next);
			if (!result.ok) {
				if (result.code === 'invalid_credentials')
					this.currentProblem.set(problemText(result.code));
				else this.showProblem(result.code);
				return;
			}
			this.changeOpen.set(false);
			this.status.set('Das Passwort wurde geändert.');
		});
	}

	protected askRemovePassword(): void {
		this.dialogProblem.set(null);
		const field = this.removePasswordField();
		if (field !== undefined) field.nativeElement.value = '';
		this.passwordDialog().nativeElement.showModal();
	}

	protected async removePassword(event: Event, password: string): Promise<void> {
		event.preventDefault();
		if (password === '') {
			this.dialogProblem.set(problemText('invalid_credentials'));
			return;
		}
		await this.run(async () => {
			const result = await this.actions.disableTotp(password);
			if (!result.ok && result.code === 'invalid_credentials') {
				this.dialogProblem.set(problemText(result.code));
				return;
			}
			this.passwordDialog().nativeElement.close();
			if (!result.ok) {
				this.showProblem(result.code);
				return;
			}
			await this.reload();
			this.status.set('Passwort und Authenticator-App wurden entfernt.');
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
			this.status.set('Die Verknüpfung wurde gelöst.');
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
			if (result.ok) this.status.set('Alle anderen Geräte wurden abgemeldet.');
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
		this.problem.set(null);
		this.status.set(null);
		try {
			await action();
		} finally {
			this.busy.set(false);
		}
	}

	private showProblem(code: AuthErrorCode): void {
		this.problem.set(problemText(code));
		afterNextRender(() => this.pageAlert()?.focus(), { injector: this.injector });
	}
}
