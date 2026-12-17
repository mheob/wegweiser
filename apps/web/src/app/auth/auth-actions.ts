/* oxlint-disable typescript/prefer-readonly-parameter-types -- the response types of Better Auth are mutable */
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { SsoProvider } from '@wegweiser/shared';
import { API_PATHS } from '@wegweiser/shared';
import { firstValueFrom } from 'rxjs';

import { AUTH_CLIENT } from '#/auth/auth-client';
import { SSO_FAILED_QUERY, SSO_LINKED_PARAM } from '#/auth/sso-return';

/** Every code a failed call can end in; the pages show a text for each of them. */
const AUTH_ERROR_CODES = [
	'account_locked',
	'cancelled',
	'invalid_code',
	'invalid_credentials',
	'invitation_invalid',
	'last_sign_in_method',
	'password_exists',
	'rate_limited',
	'session_not_fresh',
	'sign_in_expired',
	'too_many_codes',
	'unknown',
] as const;
type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

interface Failure {
	readonly code: AuthErrorCode;
	readonly ok: false;
}
type AuthResult<T = void> = Failure | { readonly ok: true; readonly value: T };

/** What `toAuthErrorCode` reads of an error: Better Auth's `code`, an HTTP status, a DOM error's `name`. */
interface AuthErrorLike {
	readonly code?: string;
	readonly name?: string;
	readonly status?: number;
}

/** The result of a Better Auth call as far as this service needs it. */
type BetterAuthCall<T> = Promise<{ data: T | null; error: AuthErrorLike | null }>;

const HTTP_BAD_REQUEST = 400;
const HTTP_TOO_MANY_REQUESTS = 429;

// Two Better Auth codes name the password but carry no secret; they map to one problem kind. The shared
// constant keeps the rule for hard-coded passwords from reading these code names as credentials.
const INVALID_CREDENTIALS: AuthErrorCode = 'invalid_credentials';

const DONE: AuthResult = { ok: true, value: undefined };

/**
 * Better Auth's codes (upper case) and ours (`{ error }` of a Nest route, lower case) in one table. A
 * WebAuthn error the person caused (they closed the dialog, the ceremony timed out) is `cancelled`.
 */
const CODES: Readonly<Partial<Record<string, AuthErrorCode>>> = {
	// The code step is locked after too many wrong codes (`SECOND_FACTOR_LOCKOUT`); it comes as a 429.
	ACCOUNT_TEMPORARILY_LOCKED: 'account_locked',
	// The passkey client answers AUTH_CANCELLED for a sign-in that failed for any non-WebAuthn reason,
	// which includes "WebAuthn not supported" in this browser; "try again" is the right message there too.
	AUTH_CANCELLED: 'cancelled',
	ERROR_CEREMONY_ABORTED: 'cancelled',
	// SimpleWebAuthn 13 turns the browser's `NotAllowedError` (dialog closed, timeout) into this code.
	// @better-auth/passkey resolves it as `{ error: { code, status: 400 } }` and does not throw it.
	ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY: 'cancelled',
	FAILED_TO_UNLINK_LAST_ACCOUNT: 'last_sign_in_method',
	INVALID_CODE: 'invalid_code',
	INVALID_EMAIL_OR_PASSWORD: INVALID_CREDENTIALS,
	INVALID_PASSWORD: INVALID_CREDENTIALS,
	// The pending password sign-in is gone (after ten minutes): only a new sign-in helps.
	INVALID_TWO_FACTOR_COOKIE: 'sign_in_expired',
	INVITATION_INVALID: 'invitation_invalid',
	LAST_SIGN_IN_METHOD: 'last_sign_in_method',
	NotAllowedError: 'cancelled',
	SESSION_NOT_FRESH: 'session_not_fresh',
	// Five wrong codes end the pending password sign-in: only a new sign-in helps.
	TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: 'too_many_codes',
	USER_ALREADY_HAS_PASSWORD: 'password_exists',
	password_exists: 'password_exists',
	session_not_fresh: 'session_not_fresh',
};

/**
 * Reads a string property of a value of unknown shape.
 *
 * @param value - The value, for example the body of an error response.
 * @param key - The property.
 * @returns The property when it is a string.
 */
function readString(value: unknown, key: string): string | undefined {
	if (typeof value !== 'object' || value === null || !(key in value)) return undefined;
	const property: unknown = Reflect.get(value, key);
	return typeof property === 'string' ? property : undefined;
}

/**
 * Reads the code of a failed HTTP call to one of our routes (`{ error }`) or a Better Auth plugin
 * route (`{ code }`). The body can be plain text or empty, so nothing is assumed.
 *
 * @param error - The thrown value of `HttpClient`.
 * @returns The error as `toAuthErrorCode` reads it.
 */
function fromHttpError(error: unknown): AuthErrorLike {
	if (!(error instanceof HttpErrorResponse)) return {};
	const body: unknown = error.error;
	return { code: readString(body, 'code') ?? readString(body, 'error'), status: error.status };
}

/**
 * Reads the name of a thrown value: the browser's WebAuthn API throws a `DOMException` such as
 * `NotAllowedError`, which is not always an `Error`.
 *
 * @param error - The thrown value.
 * @returns The error as `toAuthErrorCode` reads it.
 */
function fromThrown(error: unknown): AuthErrorLike {
	return { name: readString(error, 'name') };
}

function fail(code: AuthErrorCode): Failure {
	return { code, ok: false };
}

/**
 * Maps an error of Better Auth, of one of our routes or of the browser's WebAuthn API to a code the
 * pages can show. Never assumes a body: Better Auth answers a disabled path with plain text.
 *
 * @param error - The error with its `status` and `code`, or `null`.
 * @returns The code; `rate_limited` for any other 429, `unknown` for everything else.
 */
function toAuthErrorCode(error: AuthErrorLike | null | undefined): AuthErrorCode {
	if (error === null || error === undefined) return 'unknown';
	const known = CODES[error.code ?? ''] ?? CODES[error.name ?? ''];
	if (known !== undefined) return known;
	return error.status === HTTP_TOO_MANY_REQUESTS ? 'rate_limited' : 'unknown';
}

/**
 * Everything the app does with Better Auth and the sign-in routes of our API, behind one service.
 * Components and stories use this class or `FakeAuthActions`, never the client. Every method answers
 * with a result: an error never throws.
 */
@Injectable({ providedIn: 'root' })
class AuthActions {
	private readonly client = inject(AUTH_CLIENT);
	private readonly http = inject(HttpClient);

	/**
	 * Runs a Better Auth call. A thrown error (the browser's WebAuthn API, the network) counts as a
	 * failed call.
	 *
	 * @param call - Starts the call.
	 * @param pick - Reads the value from the data of a successful call; `null` when the data lacks it.
	 * @returns The result.
	 */
	private async run<D, V>(
		call: () => BetterAuthCall<D>,
		pick: (data: D) => V | null,
	): Promise<AuthResult<V>> {
		try {
			const { data, error } = await call();
			if (error !== null || data === null) return fail(toAuthErrorCode(error));
			const value = pick(data);
			return value === null ? fail('unknown') : { ok: true, value };
		} catch (error) {
			return fail(toAuthErrorCode(fromThrown(error)));
		}
	}

	/**
	 * Runs a Better Auth call whose answer carries nothing the app needs.
	 *
	 * @param call - Starts the call.
	 * @returns The result.
	 */
	private async runVoid(call: () => BetterAuthCall<unknown>): Promise<AuthResult> {
		const result = await this.run(call, () => true);
		return result.ok ? DONE : result;
	}

	/**
	 * Posts to one of our routes.
	 *
	 * @param path - The path.
	 * @param body - The JSON body.
	 * @param statusCode - The code of a status that the generic mapping would miss, if any.
	 * @param statusCode.code - The code.
	 * @param statusCode.status - The status.
	 * @returns The result.
	 */
	private async post(
		path: string,
		body: object,
		statusCode?: { readonly code: AuthErrorCode; readonly status: number },
	): Promise<AuthResult> {
		try {
			await firstValueFrom(this.http.post(path, body));
			return DONE;
		} catch (error) {
			const parsed = fromHttpError(error);
			if (statusCode !== undefined && parsed.status === statusCode.status)
				return fail(statusCode.code);
			return fail(toAuthErrorCode(parsed));
		}
	}

	public async signInPasskey(): Promise<AuthResult> {
		return this.runVoid(async () => this.client.signIn.passkey());
	}

	/**
	 * Signs in with e-mail and password. A password sign-in always needs the authenticator code next.
	 *
	 * @param email - The e-mail address.
	 * @param password - The password.
	 * @returns `totp` when the code is needed next, `done` when the session exists.
	 */
	public async signInPassword(
		email: string,
		password: string,
	): Promise<AuthResult<'done' | 'totp'>> {
		return this.run(
			async () => this.client.signIn.email({ email, password }),
			(data) => ('twoFactorRedirect' in data && data.twoFactorRedirect === true ? 'totp' : 'done'),
		);
	}

	/**
	 * Verifies the code of the authenticator app. Never asks to trust the device: the API refuses it.
	 *
	 * @param code - The six-digit code.
	 * @returns The result.
	 */
	public async verifyTotp(code: string): Promise<AuthResult> {
		return this.runVoid(async () => this.client.twoFactor.verifyTotp({ code }));
	}

	/**
	 * Accepts an invitation: a POST after the person's click, never on opening the link. The answer sets
	 * the setup session's cookie.
	 *
	 * @param token - The token from the link's fragment.
	 * @returns The result; every failure of the invitation is `invitation_invalid`.
	 */
	public async acceptInvitation(token: string): Promise<AuthResult> {
		return this.post(
			API_PATHS.acceptInvitation,
			{ token },
			{ code: 'invitation_invalid', status: HTTP_BAD_REQUEST },
		);
	}

	/**
	 * Sets the first password of a person without one.
	 *
	 * @param password - The new password.
	 * @returns The result; `session_not_fresh` and `password_exists` for the two refusals.
	 */
	public async createPassword(password: string): Promise<AuthResult> {
		return this.post(API_PATHS.accountPassword, { password });
	}

	/**
	 * Registers a passkey for the signed-in person. Never with a name: the passkey plugin would put it
	 * into the credential as its WebAuthn `user.name`, which the person's devices show in their account
	 * picker and which cannot change later. Without one, the credential carries the e-mail address.
	 *
	 * @returns The result.
	 */
	public async addPasskey(): Promise<AuthResult> {
		return this.runVoid(async () => this.client.passkey.addPasskey());
	}

	/**
	 * Lists the person's passkeys. The list names each by its day (`passkeyName`), so the stored name
	 * is left out.
	 *
	 * @returns The passkeys.
	 */
	public async listPasskeys(): Promise<AuthResult<readonly { createdAt: Date; id: string }[]>> {
		return this.run(
			async () => this.client.passkey.listUserPasskeys(),
			(passkeys) => passkeys.map(({ createdAt, id }) => ({ createdAt: new Date(createdAt), id })),
		);
	}

	public async deletePasskey(id: string): Promise<AuthResult> {
		return this.runVoid(async () => this.client.passkey.deletePasskey({ id }));
	}

	/**
	 * Starts the authenticator setup. The backup codes the server returns are dropped: nobody sees
	 * them, an admin resets a lost access.
	 *
	 * @param password - The person's password.
	 * @returns The `otpauth://` URI for the QR code.
	 */
	public async enableTotp(password: string): Promise<AuthResult<{ totpUri: string }>> {
		return this.run(
			async () => this.client.twoFactor.enable({ password }),
			(data) => ('totpURI' in data ? { totpUri: data.totpURI } : null),
		);
	}

	public async confirmTotp(code: string): Promise<AuthResult> {
		return this.verifyTotp(code);
	}

	public async disableTotp(password: string): Promise<AuthResult> {
		return this.runVoid(async () => this.client.twoFactor.disable({ password }));
	}

	public async changePassword(current: string, next: string): Promise<AuthResult> {
		return this.runVoid(async () =>
			this.client.changePassword({ currentPassword: current, newPassword: next }),
		);
	}

	public async revokeOtherSessions(): Promise<AuthResult> {
		return this.runVoid(async () => this.client.revokeOtherSessions());
	}

	/**
	 * Signs in with a linked SSO account; on success the browser leaves for the provider. A failed
	 * return, such as an account that is linked to nobody, comes back to the sign-in page with
	 * `?fehler=sso`, never to Better Auth's own error page.
	 *
	 * @param provider - The provider.
	 * @returns The result of starting the sign-in.
	 */
	public async signInSocial(provider: SsoProvider): Promise<AuthResult> {
		return this.runVoid(async () =>
			this.client.signIn.social({
				callbackURL: '/',
				errorCallbackURL: `/anmelden?${SSO_FAILED_QUERY}`,
				provider,
			}),
		);
	}

	/**
	 * Links an SSO account to the signed-in person; on success the browser leaves for the provider. It
	 * returns to the page with `?verknuepft=1`, or with `?fehler=sso` when the link failed.
	 *
	 * @param provider - The provider.
	 * @param callbackPath - The path of the app the provider returns to, without a query.
	 * @returns The result of starting the link; `session_not_fresh` for a session older than a day.
	 */
	public async linkSocial(provider: SsoProvider, callbackPath: string): Promise<AuthResult> {
		return this.runVoid(async () =>
			this.client.linkSocial({
				callbackURL: `${callbackPath}?${SSO_LINKED_PARAM}=1`,
				errorCallbackURL: `${callbackPath}?${SSO_FAILED_QUERY}`,
				provider,
			}),
		);
	}

	/**
	 * Unlinks an SSO account. Better Auth names the account by its row id, so the list comes first.
	 *
	 * @param provider - The provider.
	 * @returns The result; `last_sign_in_method` when it is the person's last way to sign in.
	 */
	public async unlinkSocial(provider: SsoProvider): Promise<AuthResult> {
		const accounts = await this.run(
			async () => this.client.listAccounts(),
			(list) => list,
		);
		if (!accounts.ok) return accounts;
		const account = accounts.value.find((entry) => entry.providerId === provider);
		if (account === undefined) return fail('unknown');
		return this.runVoid(async () => this.client.unlinkAccount({ accountId: account.id }));
	}

	/**
	 * Asks the server to end the session. The client resolves an HTTP error (5xx, 403) as `{ error }`
	 * instead of throwing, so this method cannot tell whether it worked: `SessionStore.signOut` asks
	 * `/api/me` afterwards. A throw (network) is ignored for the same reason.
	 */
	public async signOut(): Promise<void> {
		try {
			await this.client.signOut();
		} catch {
			// Nothing to do here: the caller checks the session afterwards.
		}
	}
}

export { AUTH_ERROR_CODES, AuthActions, toAuthErrorCode };
export type { AuthErrorCode, AuthResult };
