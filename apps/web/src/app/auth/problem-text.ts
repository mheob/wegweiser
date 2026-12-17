import type { MessageKey, Translator } from '@wegweiser/shared';

import type { AuthErrorCode } from '#/auth/auth-actions';

/**
 * The state of a page that shows no failed call but a failed return from linking a Google or
 * Microsoft account (`?fehler=sso`) on the setup and the security page. The server logs the reason;
 * the most likely one for the person is named.
 */
const LINK_FAILED = 'link_failed';

/** What an alert on the setup and the security page can say: a failed call, or a failed link. */
type Problem = AuthErrorCode | typeof LINK_FAILED;

const KEYS: Readonly<Record<Problem, MessageKey>> = {
	// This and `sign_in_expired` and `too_many_codes` come only from the code step of the sign-in page:
	// these pages confirm a code inside a session, which Better Auth neither locks nor lets expire.
	account_locked: 'auth.problem.accountLocked',
	cancelled: 'auth.problem.cancelled',
	invalid_code: 'auth.problem.invalidCode',
	invalid_credentials: 'auth.problem.invalidCredentials',
	invitation_invalid: 'auth.problem.invitationInvalid',
	last_sign_in_method: 'auth.problem.lastSignInMethod',
	link_failed: 'auth.problem.linkFailed',
	password_exists: 'auth.problem.passwordExists',
	rate_limited: 'auth.problem.rateLimited',
	session_not_fresh: 'auth.problem.sessionNotFresh',
	sign_in_expired: 'auth.problem.signInExpired',
	too_many_codes: 'auth.problem.tooManyCodes',
	unknown: 'auth.problem.unknown',
};

/**
 * The text for a failed call of the setup and the security pages. The texts avoid the address, so one
 * text serves "du" and "Sie".
 *
 * @param problem - The code of the failed call, or `LINK_FAILED`.
 * @param t - The translator of the language shown.
 * @returns The text.
 */
function problemText(problem: Problem, t: Translator): string {
	return t(KEYS[problem]);
}

/**
 * The text for a failed call during the setup. A first way in needs a session younger than a day, and
 * the setup page offers no sign-in: a person without a password needs a new link. A person with a
 * password finishes with password and app, which needs no fresh session; a reset would delete the
 * password.
 *
 * @param problem - The code of the failed call, or `LINK_FAILED`.
 * @param hasPassword - Whether the person already has a password.
 * @param t - The translator of the language shown.
 * @returns The text.
 */
function setupProblemText(problem: Problem, hasPassword: boolean, t: Translator): string {
	if (problem !== 'session_not_fresh') return problemText(problem, t);
	return t(hasPassword ? 'auth.setup.finishWithPassword' : 'auth.setup.sessionExpired');
}

export { LINK_FAILED, problemText, setupProblemText };
export type { Problem };
