import { TestBed } from '@angular/core/testing';
import { Router, type UrlTree } from '@angular/router';
import type { MeResponse } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { guideGuard, helpInShellMatch } from '#/help/help-guards';

/**
 * Runs the guide guard for a person and an address.
 *
 * @param me - The person, or `null` for nobody.
 * @param guide - The guide parameter of the address.
 * @returns `true` or the address the guard sends to.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a spec
function guard(me: MeResponse | null, guide: string): string | true {
	TestBed.configureTestingModule({ providers: [provideFakeSession(me)] });
	const result: UrlTree | true = TestBed.runInInjectionContext(() =>
		guideGuard({ params: { guide } }),
	);
	return result === true ? true : TestBed.inject(Router).serializeUrl(result);
}

describe(guideGuard, () => {
	it('opens a public guide for a signed-out visitor', () => {
		expect(guard(null, 'sign-in-passkey')).toBe(true);
	});

	it('sends a signed-out visitor of another guide to the sign-in, with the way back', () => {
		expect(guard(null, 'settings-language')).toBe(
			`/anmelden?ziel=${encodeURIComponent('/hilfe/settings-language')}`,
		);
	});

	it('sends a person without the permission to the start page', () => {
		expect(guard(BOARD_ME, 'admin-invite')).toBe('/');
	});

	it('opens a guide for a person who holds the permission', () => {
		expect(guard(ADMIN_ME, 'admin-invite')).toBe(true);
	});

	it('sends an unknown guide to the overview', () => {
		expect(guard(ADMIN_ME, 'nope')).toBe('/hilfe');
	});
});

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a spec
async function match(me: MeResponse | null): Promise<boolean> {
	TestBed.configureTestingModule({ providers: [provideFakeSession(me)] });
	return TestBed.runInInjectionContext(helpInShellMatch);
}

describe(helpInShellMatch, () => {
	it('matches only a person with a complete setup', async () => {
		await expect(match(BOARD_ME)).resolves.toBe(true);

		TestBed.resetTestingModule();

		await expect(match({ ...BOARD_ME, setupComplete: false })).resolves.toBe(false);

		TestBed.resetTestingModule();

		await expect(match(null)).resolves.toBe(false);
	});
});
