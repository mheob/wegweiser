import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { INTRODUCTION_VERSION, type MeResponse } from '@wegweiser/shared';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { IntroductionApi } from '#/tour/introduction-api';
import { StubIntroductionApi } from '#/tour/testing/stub-introduction-api';
import { Tour } from '#/tour/tour';
import { TOUR_ANCHOR_TIMEOUT_MS } from '#/tour/tour-config';

const UNSEEN: MeResponse = { ...BOARD_ME, introductionVersion: 0 };
const UNSEEN_ADMIN: MeResponse = { ...ADMIN_ME, introductionVersion: 0 };

interface Setup {
	readonly api: StubIntroductionApi;
	readonly opened: string[];
	readonly session: FakeSession;
	readonly tour: Tour;
}

/**
 * Puts the elements of the app frame into the document, as the shell would.
 *
 * @param names - The anchor names to render.
 */
function renderAnchors(names: readonly string[]): void {
	document.body.innerHTML = names.map((name) => `<i data-tour="${name}"></i>`).join('');
}

/**
 * @param me - The person, or `null` for nobody.
 * @param url - The page the person is on.
 * @returns The service with a stub server and a stub router. A reload of the session reads what
 *   the server holds.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a spec
function setup(me: MeResponse | null, url = '/'): Setup {
	const session = new FakeSession(me);
	const api = new StubIntroductionApi();
	const opened: string[] = [];
	session.onRefresh = () => {
		const current = session.me();
		if (current !== null) session.set({ ...current, introductionVersion: INTRODUCTION_VERSION });
	};
	TestBed.configureTestingModule({
		providers: [
			{ provide: SessionStore, useValue: session },
			{ provide: IntroductionApi, useValue: api },
			{
				provide: Router,
				useValue: {
					navigateByUrl: async (target: string) => {
						opened.push(target);
						await Promise.resolve();
						return true;
					},
					url,
				},
			},
			{ provide: TOUR_ANCHOR_TIMEOUT_MS, useValue: 120 },
		],
	});
	return { api, opened, session, tour: TestBed.inject(Tour) };
}

describe(Tour, () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	it('shows itself to a person who has not seen the current version', () => {
		expect(setup(UNSEEN).tour.visible()).toBe(true);
	});

	it.each([
		['has seen it', BOARD_ME],
		['is signed out', null],
		['has not finished the setup', { ...UNSEEN, setupComplete: false }],
		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a spec
	])('stays away from a person who %s', (_, me) => {
		expect(setup(me).tour.visible()).toBe(false);
	});

	it('shows again for a version that is higher than the stored one', () => {
		expect(
			setup({ ...BOARD_ME, introductionVersion: INTRODUCTION_VERSION - 1 }).tour.visible(),
		).toBe(true);
	});

	it('records and ends after the first run, and stays away after the reload', async () => {
		renderAnchors(['navigation', 'help', 'settings']);
		const { api, session, tour } = setup(UNSEEN);
		await tour.start();
		await tour.end();

		expect(api.calls).toBe(1);
		expect(session.refreshes).toBe(1);
		expect(tour.visible()).toBe(false);
		expect(tour.step()).toBeNull();
	});

	it('ends for the visit and claims nothing when recording fails', async () => {
		const { api, session, tour } = setup(UNSEEN);
		api.result = false;
		await tour.end();

		expect(tour.visible()).toBe(false);
		expect(session.refreshes).toBe(0);
		expect(session.me()?.introductionVersion).toBe(0);
	});

	it('records once when it ends twice', async () => {
		const { api, tour } = setup(UNSEEN);
		await Promise.all([tour.end(), tour.end()]);

		expect(api.calls).toBe(1);
	});

	it('runs again for the next person who signs in on the same device', async () => {
		const { api, session, tour } = setup(UNSEEN);
		api.result = false;
		await tour.end();
		session.set(UNSEEN_ADMIN);

		expect(tour.visible()).toBe(true);
	});

	it('opens again for a person who has seen it and records nothing when it ends', async () => {
		renderAnchors(['navigation', 'help', 'settings']);
		const { api, tour } = setup(BOARD_ME);
		tour.reopen();

		expect(tour.visible()).toBe(true);

		await tour.start();
		await tour.end();

		expect(tour.visible()).toBe(false);
		expect(api.calls).toBe(0);
	});
});

describe('the steps of the tour', () => {
	it('starts on the first step, which has no element and needs no page', async () => {
		const { opened, tour } = setup(UNSEEN);
		await tour.start();

		expect([tour.step()?.id]).toStrictEqual(['purpose']);
		expect(tour.progress()).toStrictEqual({ current: 1, total: 7 });
		expect(opened).toStrictEqual([]);
	});

	it('goes forward and back through the steps', async () => {
		renderAnchors(['navigation', 'help', 'settings']);
		const { tour } = setup(UNSEEN);
		await tour.start();
		await tour.next();

		expect([tour.step()?.id]).toStrictEqual(['navigation']);

		await tour.next();
		await tour.back();

		expect([tour.step()?.id]).toStrictEqual(['navigation']);
		expect(tour.first()).toBe(false);
	});

	it('ends after the last step', async () => {
		renderAnchors(['navigation', 'help', 'settings', 'projects', 'providers', 'maintenance']);
		const { api, tour } = setup(UNSEEN);
		await tour.start();
		await tour.next();
		await tour.next();
		await tour.next();
		await tour.next();
		await tour.next();
		await tour.next();

		expect(tour.last()).toBe(true);

		await tour.next();

		expect(tour.visible()).toBe(false);
		expect(api.calls).toBe(1);
	});

	it('skips a step whose element is missing and counts only the steps left', async () => {
		renderAnchors(['navigation', 'settings']);
		const { opened, tour } = setup(UNSEEN);
		await tour.start();
		await tour.next();
		await tour.next();

		expect([tour.step()?.id]).toStrictEqual(['settings']);
		expect(tour.progress()).toStrictEqual({ current: 3, total: 6 });
		// The person is already on the page of the missing element, so nothing is opened.
		expect(opened).toStrictEqual([]);
	});

	it('does not land on a dropped step when going back', async () => {
		renderAnchors(['navigation', 'settings']);
		const { tour } = setup(UNSEEN);
		await tour.start();
		await tour.next();
		await tour.next();
		await tour.back();

		expect([tour.step()?.id]).toStrictEqual(['navigation']);
	});

	it('ends when no later step can be shown', async () => {
		renderAnchors(['navigation']);
		const { tour } = setup(UNSEEN);
		await tour.start();
		await tour.next();
		await tour.next();

		expect(tour.visible()).toBe(false);
	});

	it('opens the page of a step when its element is not on the current one', async () => {
		renderAnchors(['navigation']);
		const { opened, tour } = setup(UNSEEN, '/hilfe');
		await tour.start();
		setTimeout(() => {
			renderAnchors(['navigation', 'help']);
		}, 30);
		await tour.next();
		await tour.next();

		expect([tour.step()?.id]).toStrictEqual(['help']);
		expect(opened).toStrictEqual(['/']);
	});

	it('opens the projects page for the service providers where the frame has no entry', async () => {
		renderAnchors(['navigation', 'help', 'settings', 'projects']);
		const { opened, tour } = setup(UNSEEN);
		await tour.start();
		for (let step = 1; step < 5; step += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one step after the other
			await tour.next();
		}
		setTimeout(() => {
			renderAnchors(['navigation', 'help', 'settings', 'projects', 'providers']);
		}, 30);
		await tour.next();

		expect([tour.step()?.id]).toStrictEqual(['providers']);
		expect(opened).toStrictEqual(['/projekte']);
	});

	it('offers the people step only to a person who may manage people', () => {
		renderAnchors(['navigation', 'help', 'settings', 'projects', 'people']);
		const board = setup(UNSEEN)
			.tour.steps()
			.map((step) => step.id);

		expect(board).not.toContain('people');

		TestBed.resetTestingModule();

		expect(
			setup(UNSEEN_ADMIN)
				.tour.steps()
				.map((step) => step.id),
		).toContain('people');
	});
});
