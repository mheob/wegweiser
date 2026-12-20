import { TestBed } from '@angular/core/testing';
import { INTRODUCTION_VERSION, type MeResponse } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { Introduction } from '#/introduction/introduction';
import { IntroductionApi } from '#/introduction/introduction-api';
import { StubIntroductionApi } from '#/introduction/testing/stub-introduction-api';

const UNSEEN: MeResponse = { ...BOARD_ME, introductionVersion: 0 };

interface Setup {
	readonly api: StubIntroductionApi;
	readonly intro: Introduction;
	readonly session: FakeSession;
}

/**
 * @param me - The person, or `null` for nobody.
 * @returns The service with its stub server. A reload of the session reads what the server holds.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a spec
function setup(me: MeResponse | null): Setup {
	const session = new FakeSession(me);
	const api = new StubIntroductionApi();
	// What a reload from the server answers: the version the person recorded.
	session.onRefresh = () => {
		const current = session.me();
		if (current !== null) session.set({ ...current, introductionVersion: INTRODUCTION_VERSION });
	};
	TestBed.configureTestingModule({
		providers: [
			{ provide: SessionStore, useValue: session },
			{ provide: IntroductionApi, useValue: api },
		],
	});
	return { api, intro: TestBed.inject(Introduction), session };
}

describe(Introduction, () => {
	it('shows itself to a person who has not seen the current version', () => {
		expect(setup(UNSEEN).intro.visible()).toBe(true);
	});

	it.each([
		['has seen it', BOARD_ME],
		['is signed out', null],
		['has not finished the setup', { ...UNSEEN, setupComplete: false }],
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a spec
	])('stays away from a person who %s', (_, me) => {
		expect(setup(me).intro.visible()).toBe(false);
	});

	it('records and closes after the first showing, and stays closed after the reload', async () => {
		const { api, intro, session } = setup(UNSEEN);
		await intro.close();

		expect(api.calls).toBe(1);
		expect(session.refreshes).toBe(1);
		expect(intro.visible()).toBe(false);
	});

	it('closes for the visit and claims nothing when recording fails', async () => {
		const { api, intro, session } = setup(UNSEEN);
		api.result = false;
		await intro.close();

		expect(intro.visible()).toBe(false);
		expect(session.refreshes).toBe(0);
		expect(session.me()?.introductionVersion).toBe(0);
	});

	it('records once when it is closed twice', async () => {
		const { api, intro } = setup(UNSEEN);
		await Promise.all([intro.close(), intro.close()]);

		expect(api.calls).toBe(1);
	});

	it('shows again for the next person who signs in on the same device', async () => {
		const { api, intro, session } = setup(UNSEEN);
		api.result = false;
		await intro.close();
		session.set({ ...ADMIN_ME, introductionVersion: 0 });

		expect(intro.visible()).toBe(true);
	});

	it('shows again for a version that is higher than the stored one', () => {
		const { intro } = setup({ ...BOARD_ME, introductionVersion: INTRODUCTION_VERSION - 1 });

		expect(intro.visible()).toBe(true);
	});

	it('opens again for a person who has seen it and records nothing when closed', async () => {
		const { api, intro } = setup(BOARD_ME);
		intro.reopen();

		expect(intro.visible()).toBe(true);

		await intro.close();

		expect(intro.visible()).toBe(false);
		expect(api.calls).toBe(0);
	});

	it('offers the steps of the person: the invite step only with the right', () => {
		const board = setup(BOARD_ME)
			.intro.steps()
			.map((step) => step.id);

		expect(board).not.toContain('invite');

		TestBed.resetTestingModule();

		expect(
			setup(ADMIN_ME)
				.intro.steps()
				.map((step) => step.id),
		).toContain('invite');
	});
});
