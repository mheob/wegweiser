/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Locale, MessageKey } from '@wegweiser/shared';
import { acceptInvitationRequestSchema } from '@wegweiser/shared';

import type { AuthErrorCode } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { InvitationToken } from '#/auth/invitation-token';
import { SessionStore } from '#/auth/session-store';
import { I18n } from '#/i18n/i18n';
import { LanguageSwitch } from '#/i18n/language-switch';
import { LocaleApi } from '#/i18n/locale-api';
import { TPipe } from '#/i18n/t-pipe';
import { IconComponent } from '#/ui/icon';
import { WegLogoComponent } from '#/ui/weg-logo';
import { WordmarkComponent } from '#/ui/wordmark';

type Problem = 'incomplete' | 'invalid' | 'rate_limited' | 'unknown';

const PROBLEM_KEYS: Readonly<Record<Problem, MessageKey>> = {
	incomplete: 'auth.invitation.problem.incomplete',
	invalid: 'auth.invitation.problem.invalid',
	rate_limited: 'auth.invitation.problem.rateLimited',
	unknown: 'auth.invitation.problem.unknown',
};

/**
 * Reads the token from the fragment and removes the fragment from the address, so it stays out of the
 * history and of anything the person copies.
 *
 * @param document - The page's document.
 * @param kept - The token kept in memory for the visit.
 * @returns The token when it is well formed, else `null`.
 */
function takeToken(document: Document, kept: InvitationToken): string | null {
	const view = document.defaultView;
	if (view === null) return null;
	const raw = view.location.hash.slice(1);
	// No fragment: the person may come back from the help, where the token was kept in memory.
	if (raw === '') return kept.value;
	const { pathname, search } = view.location;
	view.history.replaceState(view.history.state, '', `${pathname}${search}`);
	const parsed = acceptInvitationRequestSchema.safeParse({ token: raw });
	kept.value = parsed.success ? parsed.data.token : null;
	return kept.value;
}

/**
 * Maps a failed accept to the text. Every failure of the invitation itself is `invalid`.
 *
 * @param code - The code of the failed call.
 * @returns The problem to show.
 */
function toProblem(code: AuthErrorCode): Problem {
	if (code === 'invitation_invalid') return 'invalid';
	return code === 'rate_limited' ? 'rate_limited' : 'unknown';
}

/**
 * The invitation page. Opening the link only shows the page: nothing is sent until the person clicks,
 * because mail scanners and link previews open links and a request would use the invitation up.
 */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, RouterLink, LanguageSwitch, TPipe, WegLogoComponent, WordmarkComponent],
	selector: 'app-invitation-page',
	styleUrl: './auth-page.css',
	templateUrl: './invitation-page.html',
})
export class InvitationPage {
	private readonly actions = inject(AuthActions);
	private readonly i18n = inject(I18n);
	private readonly localeApi = inject(LocaleApi);
	private readonly router = inject(Router);
	private readonly session = inject(SessionStore);
	private readonly kept = inject(InvitationToken);
	private readonly token = takeToken(inject(DOCUMENT), this.kept);

	protected readonly busy = signal(false);
	/**
	 * The language the person picked on this page, or `null`. Only an explicit pick counts: not the
	 * browser language, not a language the device had stored before.
	 */
	protected readonly picked = signal<Locale | null>(null);
	protected readonly problem = signal<Problem | null>(this.token === null ? 'incomplete' : null);
	protected readonly problemText = computed(() => {
		const problem = this.problem();
		return problem === null ? '' : this.i18n.translate(PROBLEM_KEYS[problem]);
	});
	protected readonly welcome = computed(() => this.problem() === null);
	protected readonly canAccept = computed(
		() => this.token !== null && this.problem() !== 'invalid' && this.problem() !== 'incomplete',
	);

	protected async accept(): Promise<void> {
		if (this.token === null || this.busy()) return;
		this.busy.set(true);
		this.problem.set(null);
		try {
			const result = await this.actions.acceptInvitation(this.token);
			if (result.ok) {
				this.kept.value = null;
				await this.continueToSetup();
			} else this.problem.set(toProblem(result.code));
		} finally {
			this.busy.set(false);
		}
	}

	/**
	 * The session cookie is set: the store loads the person first, or the guard of `/einrichten` would
	 * see nobody. A language picked on this page is saved before that, so the person that comes back
	 * holds it and the language applier shows the same one; without a pick the invited language
	 * applies. A refused save leaves the invited language (the setup page has the switch too).
	 */
	private async continueToSetup(): Promise<void> {
		const picked = this.picked();
		if (picked !== null) await this.localeApi.save(picked);
		await this.session.refresh();
		await this.router.navigateByUrl('/einrichten');
	}
}
