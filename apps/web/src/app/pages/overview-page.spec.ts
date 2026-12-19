import { TestBed } from '@angular/core/testing';
import type { MeResponse } from '@wegweiser/shared';
import { assert, describe, expect, it } from 'vite-plus/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { OverviewPage } from '#/pages/overview-page';

const TEXT =
	'Hier entstehen Aufgaben, Termine und Sitzungen. Die ersten Bereiche folgen mit den nächsten Ausbaustufen.';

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
	it('greets the person by the first word of the name', async () => {
		await expect(leadFor(BOARD_ME)).resolves.toBe(`Hallo Erika. ${TEXT}`);
	});

	it('greets a one-word name', async () => {
		await expect(leadFor({ ...BOARD_ME, name: 'Cher' })).resolves.toBe(`Hallo Cher. ${TEXT}`);
	});

	it('leaves the greeting out without a name', async () => {
		await expect(leadFor(null)).resolves.toBe(TEXT);
	});
});
