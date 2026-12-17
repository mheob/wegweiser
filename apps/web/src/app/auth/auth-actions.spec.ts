/* oxlint-disable promise/prefer-await-to-callbacks, typescript/prefer-readonly-parameter-types -- `it.each` rows of example data */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { AuthActions, toAuthErrorCode } from '#/auth/auth-actions';
import { AUTH_CLIENT } from '#/auth/auth-client';

describe(toAuthErrorCode, () => {
	it.each([
		[{ status: 429 }, 'rate_limited'],
		// The lock after too many wrong codes comes as a 429 with a code of its own.
		[{ code: 'ACCOUNT_TEMPORARILY_LOCKED', status: 429 }, 'account_locked'],
		// The pending sign-in has ended: after ten minutes, or after five wrong codes.
		[{ code: 'INVALID_TWO_FACTOR_COOKIE', status: 401 }, 'sign_in_expired'],
		[{ code: 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE', status: 400 }, 'too_many_codes'],
		[{ code: 'INVALID_EMAIL_OR_PASSWORD', status: 401 }, 'invalid_credentials'],
		[{ code: 'INVALID_PASSWORD', status: 400 }, 'invalid_credentials'],
		[{ code: 'INVALID_CODE', status: 401 }, 'invalid_code'],
		[{ code: 'SESSION_NOT_FRESH', status: 403 }, 'session_not_fresh'],
		[{ code: 'LAST_SIGN_IN_METHOD', status: 400 }, 'last_sign_in_method'],
		[{ code: 'FAILED_TO_UNLINK_LAST_ACCOUNT', status: 400 }, 'last_sign_in_method'],
		[{ name: 'NotAllowedError' }, 'cancelled'],
		[{ code: 'AUTH_CANCELLED', status: 400 }, 'cancelled'],
		[{ code: 'SOMETHING_NEW', status: 500 }, 'unknown'],
		[null, 'unknown'],
	])('maps Better Auth error %j to %s', (error, code) => {
		expect(toAuthErrorCode(error)).toBe(code);
	});
});

describe(AuthActions, () => {
	let http: HttpTestingController;

	/**
	 * Builds the service around a fake Better Auth client.
	 *
	 * @param client - The parts of the client a test needs.
	 * @returns The service.
	 */
	function create(client: object = {}): AuthActions {
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: AUTH_CLIENT, useValue: client },
			],
		});
		http = TestBed.inject(HttpTestingController);
		return TestBed.inject(AuthActions);
	}

	beforeEach(() => {
		TestBed.resetTestingModule();
	});

	afterEach(() => {
		http.verify();
	});

	it('reports the code step', async () => {
		const email = vi.fn().mockResolvedValue({ data: { twoFactorRedirect: true }, error: null });
		const actions = create({ signIn: { email } });

		await expect(
			actions.signInPassword('erika@example.org', 'geheim-geheim-1'),
		).resolves.toStrictEqual({
			ok: true,
			value: 'totp',
		});
		expect(email).toHaveBeenCalledWith({ email: 'erika@example.org', password: 'geheim-geheim-1' });
	});

	it('reports a finished sign-in', async () => {
		const actions = create({
			signIn: { email: vi.fn().mockResolvedValue({ data: { user: {} }, error: null }) },
		});

		await expect(
			actions.signInPassword('erika@example.org', 'geheim-geheim-1'),
		).resolves.toStrictEqual({
			ok: true,
			value: 'done',
		});
	});

	it('never asks to trust the device when it verifies the code', async () => {
		const verifyTotp = vi.fn().mockResolvedValue({ data: { token: 'x' }, error: null });
		const actions = create({ twoFactor: { verifyTotp } });

		await actions.verifyTotp('123456');

		expect(verifyTotp).toHaveBeenCalledWith({ code: '123456' });
	});

	it('turns an error of the client into a code', async () => {
		const actions = create({
			twoFactor: {
				verifyTotp: vi
					.fn()
					.mockResolvedValue({ data: null, error: { code: 'INVALID_CODE', status: 401 } }),
			},
		});

		await expect(actions.verifyTotp('000000')).resolves.toStrictEqual({
			code: 'invalid_code',
			ok: false,
		});
	});

	// SimpleWebAuthn 13 turns the browser's NotAllowedError into this code, and @better-auth/passkey
	// resolves it as an error (status 400) instead of throwing.
	it.each(['signInPasskey', 'addPasskey'] as const)(
		'turns a cancelled ceremony of %s into cancelled',
		async (method) => {
			const answer = vi.fn().mockResolvedValue({
				data: null,
				error: { code: 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY', status: 400 },
			});
			const actions = create({ passkey: { addPasskey: answer }, signIn: { passkey: answer } });

			await expect(actions[method]()).resolves.toStrictEqual({
				code: 'cancelled',
				ok: false,
			});
		},
	);

	// The passkey plugin would put a name into the credential as its WebAuthn `user.name`, which the
	// person's devices show in their account picker. Without one, the plugin uses the e-mail address.
	it('registers a passkey without a name', async () => {
		const addPasskey = vi.fn().mockResolvedValue({ data: { id: 'passkey-1' }, error: null });
		const actions = create({ passkey: { addPasskey } });

		await expect(actions.addPasskey()).resolves.toStrictEqual({ ok: true, value: undefined });
		expect(addPasskey).toHaveBeenCalledWith();
	});

	it('turns a thrown NotAllowedError into cancelled', async () => {
		const notAllowed = new DOMException('The operation was cancelled', 'NotAllowedError');
		const actions = create({ signIn: { passkey: vi.fn().mockRejectedValue(notAllowed) } });

		await expect(actions.signInPasskey()).resolves.toStrictEqual({ code: 'cancelled', ok: false });
	});

	it('does not assume a JSON body from the client', async () => {
		const actions = create({
			signIn: {
				passkey: vi.fn().mockResolvedValue({
					data: null,
					error: { message: 'Not Found', status: 404, statusText: 'Not Found' },
				}),
			},
		});

		await expect(actions.signInPasskey()).resolves.toStrictEqual({ code: 'unknown', ok: false });
	});

	it('returns the key of the authenticator setup without the backup codes', async () => {
		const actions = create({
			twoFactor: {
				enable: vi.fn().mockResolvedValue({
					data: { backupCodes: ['a'], method: 'totp', totpURI: 'otpauth://totp/x?secret=Y' },
					error: null,
				}),
			},
		});

		await expect(actions.enableTotp('geheim-geheim-1')).resolves.toStrictEqual({
			ok: true,
			value: { totpUri: 'otpauth://totp/x?secret=Y' },
		});
	});

	it('signs in with a provider and comes back to the sign-in page on a failure', async () => {
		const social = vi.fn().mockResolvedValue({ data: { redirect: true, url: 'x' }, error: null });
		const actions = create({ signIn: { social } });

		await expect(actions.signInSocial('google')).resolves.toStrictEqual({
			ok: true,
			value: undefined,
		});
		expect(social).toHaveBeenCalledWith({
			callbackURL: '/',
			errorCallbackURL: '/anmelden?fehler=sso',
			provider: 'google',
		});
	});

	it('links an account and comes back to the page, with a mark for success or failure', async () => {
		const linkSocial = vi
			.fn()
			.mockResolvedValue({ data: { redirect: true, url: 'x' }, error: null });
		const actions = create({ linkSocial });

		await expect(actions.linkSocial('microsoft', '/einrichten')).resolves.toStrictEqual({
			ok: true,
			value: undefined,
		});
		expect(linkSocial).toHaveBeenCalledWith({
			callbackURL: '/einrichten?verknuepft=1',
			errorCallbackURL: '/einrichten?fehler=sso',
			provider: 'microsoft',
		});
	});

	it('reports an old session when linking', async () => {
		const actions = create({
			linkSocial: vi.fn().mockResolvedValue({
				data: null,
				error: { code: 'SESSION_NOT_FRESH', status: 403 },
			}),
		});

		await expect(actions.linkSocial('google', '/einstellungen/sicherheit')).resolves.toStrictEqual({
			code: 'session_not_fresh',
			ok: false,
		});
	});

	it('unlinks an account by its id', async () => {
		const unlinkAccount = vi.fn().mockResolvedValue({ data: { status: true }, error: null });
		const actions = create({
			listAccounts: vi.fn().mockResolvedValue({
				data: [
					{ id: 'row-1', providerId: 'credential' },
					{ id: 'row-2', providerId: 'google' },
				],
				error: null,
			}),
			unlinkAccount,
		});

		await expect(actions.unlinkSocial('google')).resolves.toStrictEqual({
			ok: true,
			value: undefined,
		});
		expect(unlinkAccount).toHaveBeenCalledWith({ accountId: 'row-2' });
	});

	describe('invitation', () => {
		it('posts the token and reports success', async () => {
			const actions = create();
			const result = actions.acceptInvitation('t'.repeat(43));
			const request = http.expectOne(API_PATHS.acceptInvitation);

			expect(request.request.method).toBe('POST');
			expect(request.request.body).toStrictEqual({ token: 't'.repeat(43) });

			request.flush({ ok: true });

			await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });
		});

		it('maps INVITATION_INVALID and any 400 to invitation_invalid', async () => {
			const actions = create();
			const coded = actions.acceptInvitation('a');
			http
				.expectOne(API_PATHS.acceptInvitation)
				.flush(
					{ code: 'INVITATION_INVALID', message: 'x' },
					{ status: 400, statusText: 'Bad Request' },
				);
			const plain = actions.acceptInvitation('b');
			http
				.expectOne(API_PATHS.acceptInvitation)
				.flush('Bad Request', { status: 400, statusText: 'Bad Request' });

			await expect(coded).resolves.toStrictEqual({ code: 'invitation_invalid', ok: false });
			await expect(plain).resolves.toStrictEqual({ code: 'invitation_invalid', ok: false });
		});

		it('maps a plain-text 404 to unknown', async () => {
			const actions = create();
			const result = actions.acceptInvitation('a');
			http
				.expectOne(API_PATHS.acceptInvitation)
				.flush('Not Found', { status: 404, statusText: 'Not Found' });

			await expect(result).resolves.toStrictEqual({ code: 'unknown', ok: false });
		});
	});

	describe('password', () => {
		it('maps the two refusals of the password route', async () => {
			const actions = create();
			const stale = actions.createPassword('geheim-geheim-1');
			http
				.expectOne(API_PATHS.accountPassword)
				.flush({ error: 'session_not_fresh' }, { status: 403, statusText: 'Forbidden' });
			const taken = actions.createPassword('geheim-geheim-1');
			http
				.expectOne(API_PATHS.accountPassword)
				.flush({ error: 'password_exists' }, { status: 409, statusText: 'Conflict' });

			await expect(stale).resolves.toStrictEqual({ code: 'session_not_fresh', ok: false });
			await expect(taken).resolves.toStrictEqual({ code: 'password_exists', ok: false });
		});
	});
});
