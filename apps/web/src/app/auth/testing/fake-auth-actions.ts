import type { AuthActions, AuthResult } from '#/auth/auth-actions';

const OK: AuthResult = { ok: true, value: undefined };
// cspell:disable-next-line
const EXAMPLE_TOTP_URI = 'otpauth://totp/WEGweiser:erika@example.org?secret=JBSWY3DPEHPK3PXP';

/**
 * A stand-in for `AuthActions` in stories and specs: no client, no network. Every method answers with
 * success; `calls` lists the method names in the order they were called. Provide it with
 * `{ provide: AuthActions, useClass: FakeAuthActions }`.
 */
export class FakeAuthActions implements Record<keyof AuthActions, unknown> {
	public readonly calls: string[] = [];

	private async answer<T>(name: string, value: T): Promise<T> {
		await Promise.resolve();
		this.calls.push(name);
		return value;
	}

	public async acceptInvitation(): Promise<AuthResult> {
		return this.answer('acceptInvitation', OK);
	}

	public async addPasskey(): Promise<AuthResult> {
		return this.answer('addPasskey', OK);
	}

	public async changePassword(): Promise<AuthResult> {
		return this.answer('changePassword', OK);
	}

	public async confirmTotp(): Promise<AuthResult> {
		return this.answer('confirmTotp', OK);
	}

	public async createPassword(): Promise<AuthResult> {
		return this.answer('createPassword', OK);
	}

	public async deletePasskey(): Promise<AuthResult> {
		return this.answer('deletePasskey', OK);
	}

	public async disableTotp(): Promise<AuthResult> {
		return this.answer('disableTotp', OK);
	}

	public async enableTotp(): Promise<AuthResult<{ totpUri: string }>> {
		return this.answer('enableTotp', { ok: true, value: { totpUri: EXAMPLE_TOTP_URI } });
	}

	public async linkSocial(): Promise<AuthResult> {
		return this.answer('linkSocial', OK);
	}

	public async listPasskeys(): Promise<
		AuthResult<readonly { createdAt: Date; id: string; name: string }[]>
	> {
		return this.answer('listPasskeys', { ok: true, value: [] });
	}

	public async revokeOtherSessions(): Promise<AuthResult> {
		return this.answer('revokeOtherSessions', OK);
	}

	public async signInPasskey(): Promise<AuthResult> {
		return this.answer('signInPasskey', OK);
	}

	public async signInPassword(): Promise<AuthResult<'done' | 'totp'>> {
		return this.answer('signInPassword', { ok: true, value: 'totp' });
	}

	public async signInSocial(): Promise<AuthResult> {
		return this.answer('signInSocial', OK);
	}

	public async signOut(): Promise<void> {
		await this.answer('signOut', null);
	}

	public async unlinkSocial(): Promise<AuthResult> {
		return this.answer('unlinkSocial', OK);
	}

	public async verifyTotp(): Promise<AuthResult> {
		return this.answer('verifyTotp', OK);
	}
}
