import { TestBed } from '@angular/core/testing';
import type { MeResponse } from '@wegweiser/shared';
import { assert, describe, expect, it } from 'vite-plus/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { I18n } from '#/i18n/i18n';
import { OverviewPage } from '#/pages/overview-page';

const TEXT = 'Hier entstehen bald Aufgaben, Termine und Sitzungen.';

/**
 * Renders the overview page for a person and reads its lead.
 *
 * @param me - The signed-in person, or `null` for nobody.
 * @returns The text of the lead.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a spec
async function leadFor(me: MeResponse | null): Promise<string | null | undefined> {
	TestBed.configureTestingModule({ providers: [provideFakeSession(me)] });
	const fixture = TestBed.createComponent(OverviewPage);
	await fixture.whenStable();

	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	return host.querySelector('p.wg-pagehead__lead')?.textContent;
}

describe(OverviewPage, () => {
	it('greets the person by the first word of the name in one sentence', async () => {
		await expect(leadFor(BOARD_ME)).resolves.toBe(
			'Hallo Erika, hier entstehen bald Aufgaben, Termine und Sitzungen.',
		);
	});

	it('greets a one-word name', async () => {
		await expect(leadFor({ ...BOARD_ME, name: 'Cher' })).resolves.toBe(
			'Hallo Cher, hier entstehen bald Aufgaben, Termine und Sitzungen.',
		);
	});

	it('leaves the greeting out without a name', async () => {
		await expect(leadFor(null)).resolves.toBe(TEXT);
	});

	it('follows a language switch', async () => {
		TestBed.configureTestingModule({ providers: [provideFakeSession(BOARD_ME)] });
		const fixture = TestBed.createComponent(OverviewPage);
		await TestBed.inject(I18n).use('en');
		await fixture.whenStable();

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('p.wg-pagehead__lead')?.textContent).toBe(
			'Hello Erika, this is where tasks, appointments and meetings will appear soon.',
		);
	});
});
