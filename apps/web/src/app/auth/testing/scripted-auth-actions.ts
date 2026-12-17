/* oxlint-disable typescript/prefer-readonly-parameter-types -- a story's doubles are mutable */
import type { SsoProvider } from '@wegweiser/shared';

import type { AuthResult } from '#/auth/auth-actions';
import { AuthActions } from '#/auth/auth-actions';
import { FakeAuthActions } from '#/auth/testing/fake-auth-actions';

const OK: AuthResult = { ok: true, value: undefined };

/** A passkey as `AuthActions.listPasskeys` lists it. */
interface ExamplePasskey {
	readonly createdAt: Date;
	readonly id: string;
}

/** The answers a story picks; a method without an answer succeeds. */
interface ScriptedAnswers {
	readonly addPasskey?: AuthResult;
	readonly changePassword?: AuthResult;
	readonly confirmTotp?: AuthResult;
	readonly createPassword?: AuthResult;
	readonly deletePasskey?: AuthResult;
	readonly disableTotp?: AuthResult;
	readonly enableTotp?: AuthResult<{ totpUri: string }>;
	readonly linkSocial?: AuthResult;
	readonly revokeOtherSessions?: AuthResult;
	readonly signInSocial?: AuthResult;
	readonly unlinkSocial?: AuthResult;
}

// cspell:disable-next-line
const EXAMPLE_URI =
	'otpauth://totp/WEGweiser:erika%40example.org?secret=ABC2DEF3GHI4JKL5&issuer=WEGweiser';

/**
 * A `FakeAuthActions` whose answers a story picks, with the passkeys it lists and the arguments it
 * received. A successful `deletePasskey` removes the passkey from the list.
 */
class ScriptedAuthActions extends FakeAuthActions {
	/** The first argument of each call, by method name. */
	public readonly received: Record<string, unknown[]> = {};
	private passkeys: readonly ExamplePasskey[];

	public constructor(
		private readonly answers: ScriptedAnswers = {},
		passkeys: readonly ExamplePasskey[] = [],
	) {
		super();
		this.passkeys = passkeys;
	}

	private async scripted<T>(name: string, argument: unknown, answer: T): Promise<T> {
		await Promise.resolve();
		this.calls.push(name);
		(this.received[name] ??= []).push(argument);
		return answer;
	}

	/**
	 * @param name - A name the page should never pass (`AuthActions.addPasskey`).
	 * @returns The scripted answer.
	 */
	public override async addPasskey(name?: unknown): Promise<AuthResult> {
		return this.scripted('addPasskey', name, this.answers.addPasskey ?? OK);
	}

	public override async changePassword(current?: string): Promise<AuthResult> {
		return this.scripted('changePassword', current, this.answers.changePassword ?? OK);
	}

	public override async confirmTotp(code?: string): Promise<AuthResult> {
		return this.scripted('confirmTotp', code, this.answers.confirmTotp ?? OK);
	}

	public override async createPassword(password?: string): Promise<AuthResult> {
		return this.scripted('createPassword', password, this.answers.createPassword ?? OK);
	}

	public override async deletePasskey(id?: string): Promise<AuthResult> {
		const answer = this.answers.deletePasskey ?? OK;
		if (answer.ok) this.passkeys = this.passkeys.filter((passkey) => passkey.id !== id);
		return this.scripted('deletePasskey', id, answer);
	}

	public override async disableTotp(password?: string): Promise<AuthResult> {
		return this.scripted('disableTotp', password, this.answers.disableTotp ?? OK);
	}

	public override async enableTotp(password?: string): Promise<AuthResult<{ totpUri: string }>> {
		return this.scripted(
			'enableTotp',
			password,
			this.answers.enableTotp ?? { ok: true, value: { totpUri: EXAMPLE_URI } },
		);
	}

	/**
	 * @param provider - The provider.
	 * @param callbackPath - The page the provider returns to.
	 * @returns The scripted answer; `received` keeps both arguments as one entry.
	 */
	public override async linkSocial(
		provider?: SsoProvider,
		callbackPath?: string,
	): Promise<AuthResult> {
		return this.scripted('linkSocial', [provider, callbackPath], this.answers.linkSocial ?? OK);
	}

	public override async listPasskeys(): Promise<AuthResult<readonly ExamplePasskey[]>> {
		return this.scripted('listPasskeys', undefined, { ok: true, value: this.passkeys });
	}

	public override async revokeOtherSessions(): Promise<AuthResult> {
		return this.scripted('revokeOtherSessions', undefined, this.answers.revokeOtherSessions ?? OK);
	}

	public override async signInSocial(provider?: SsoProvider): Promise<AuthResult> {
		return this.scripted('signInSocial', provider, this.answers.signInSocial ?? OK);
	}

	public override async unlinkSocial(provider?: SsoProvider): Promise<AuthResult> {
		return this.scripted('unlinkSocial', provider, this.answers.unlinkSocial ?? OK);
	}
}

/**
 * A provider that gives every render of a story its own `ScriptedAuthActions`, and keeps the latest one
 * in `holder` for the `play` function to read.
 *
 * @param holder - Where the page's instance is kept.
 * @param holder.fake - The instance of the running story.
 * @param answers - The answers of the instance.
 * @param passkeys - The passkeys it lists.
 * @returns A provider for `applicationConfig`.
 */
function provideScripted(
	holder: { fake: ScriptedAuthActions },
	answers: ScriptedAnswers = {},
	passkeys: readonly ExamplePasskey[] = [],
): { provide: typeof AuthActions; useFactory: () => ScriptedAuthActions } {
	return {
		provide: AuthActions,
		useFactory: () => {
			holder.fake = new ScriptedAuthActions(answers, passkeys);
			return holder.fake;
		},
	};
}

export { provideScripted, ScriptedAuthActions };
export type { ExamplePasskey, ScriptedAnswers };
