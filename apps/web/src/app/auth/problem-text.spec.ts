import { createTranslator, loadMessages, type Translator } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { AUTH_ERROR_CODES } from '#/auth/auth-actions';
import type { Problem } from '#/auth/problem-text';
import { LINK_FAILED, problemText, setupProblemText } from '#/auth/problem-text';

/** Every code of a failed call, and the failed link. */
const PROBLEMS: readonly Problem[] = [...AUTH_ERROR_CODES, LINK_FAILED];

/**
 * A translator that answers with the key, to learn which message a text is made of.
 *
 * @param key - The message key.
 * @returns The key.
 */
const keyOf: Translator = (key) => key;

describe('the problem texts', () => {
	it('every error code has a text in every language', async () => {
		const german = await loadMessages('de');
		const english = await loadMessages('en');

		// The two texts of the setup page for a session that is not fresh come on top of the codes.
		const keys = [
			...PROBLEMS.map((code) => ({
				code,
				key: problemText(code, keyOf),
			})),
			{
				code: 'session_not_fresh with a password',
				key: setupProblemText('session_not_fresh', true, keyOf),
			},
			{
				code: 'session_not_fresh without',
				key: setupProblemText('session_not_fresh', false, keyOf),
			},
		];

		for (const { code, key } of keys) {
			// The translator falls back to German, so a missing English text is looked for in the
			// catalog itself.
			for (const catalog of [german, english]) {
				const texts: Readonly<Record<string, string | undefined>> = catalog;

				expect(Object.hasOwn(texts, key), `${code}: ${key}`).toBe(true);
				expect(texts[key]?.trim(), `${code}: ${key}`).not.toBe('');
				expect(texts[key], `${code}: ${key}`).not.toBe(key);
			}
		}
	});

	it('answers every code with the message of that code', () => {
		expect(problemText('invalid_credentials', keyOf)).toBe('auth.problem.invalidCredentials');
		expect(problemText('rate_limited', keyOf)).toBe('auth.problem.rateLimited');
		expect(problemText('last_sign_in_method', keyOf)).toBe('auth.problem.lastSignInMethod');
		expect(problemText(LINK_FAILED, keyOf)).toBe('auth.problem.linkFailed');
	});

	it('writes the same code differently in the two languages', async () => {
		const german = createTranslator('de', await loadMessages('de'));
		const english = createTranslator('en', await loadMessages('en'));

		for (const problem of PROBLEMS) {
			expect(problemText(problem, english), `${problem} in English`).not.toBe(
				problemText(problem, german),
			);
		}
	});

	describe(setupProblemText, () => {
		it('keeps the general text for every code but a session that is not fresh', () => {
			for (const code of AUTH_ERROR_CODES.filter(
				(candidate) => candidate !== 'session_not_fresh',
			)) {
				expect(setupProblemText(code, true, keyOf)).toBe(problemText(code, keyOf));
				expect(setupProblemText(code, false, keyOf)).toBe(problemText(code, keyOf));
			}
		});

		it('sends a person with a password back to password and app', () => {
			expect(setupProblemText('session_not_fresh', true, keyOf)).toBe(
				'auth.setup.finishWithPassword',
			);
		});

		it('sends a person without a password to the admin for a new link', () => {
			expect(setupProblemText('session_not_fresh', false, keyOf)).toBe('auth.setup.sessionExpired');
		});

		it('has both setup texts in English', async () => {
			const german = createTranslator('de', await loadMessages('de'));
			const english = createTranslator('en', await loadMessages('en'));

			for (const hasPassword of [false, true]) {
				expect(setupProblemText('session_not_fresh', hasPassword, english)).not.toBe(
					setupProblemText('session_not_fresh', hasPassword, german),
				);
			}
		});
	});
});
