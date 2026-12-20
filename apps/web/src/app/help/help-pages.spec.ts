import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MeResponse } from '@wegweiser/shared';
import { API_PATHS } from '@wegweiser/shared';
import { assert, describe, expect, it } from 'vite-plus/test';

import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { GlossaryPage } from '#/help/glossary-page';
import { GuidePage } from '#/help/guide-page';
import { HelpOverviewPage } from '#/help/help-overview-page';
import { provideGuideRoute } from '#/help/testing/fake-guide-route';

/**
 * Renders a page for a person, answers the contact request and returns the page's element.
 *
 * @param page - The page component.
 * @param me - The person, or `null` for nobody.
 * @param guide - The `guide` parameter of the address, for the guide page.
 * @returns The page element and the request controller.
 */
function render(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Angular's component type
	page: Type<unknown>,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- example data of a spec
	me: MeResponse | null,
	guide?: string,
): { host: HTMLElement; http: HttpTestingController } {
	TestBed.configureTestingModule({
		providers: [
			provideFakeSession(me),
			provideHttpClient(),
			provideHttpClientTesting(),
			provideRouter([]),
			provideGuideRoute(guide),
		],
	});
	const fixture = TestBed.createComponent(page);
	// Not stable yet: the contact request is open until the spec answers it.
	TestBed.tick();
	const http = TestBed.inject(HttpTestingController);
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	return { host, http };
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- DOM types are mutable
const links = (host: HTMLElement): string[] =>
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- DOM types are mutable
	[...host.querySelectorAll('a')].map((link) => String(link.getAttribute('href')));

describe('the help pages', () => {
	it('lists only the sign-in guides on the overview for a visitor, and asks the public contact route', async () => {
		const { host, http } = render(HelpOverviewPage, null);
		http.expectOne(API_PATHS.contact).flush({ contactEmail: 'beirat@example.org' });
		await TestBed.inject(ApplicationRef).whenStable();

		expect(host.querySelectorAll('section.wg-card')).toHaveLength(3);
		expect(links(host)).toContain('/hilfe/sign-in-passkey');
		expect(links(host)).not.toContain('/hilfe/admin-invite');
		expect(links(host)).not.toContain('/hilfe/settings-language');
		expect(links(host)).toContain('mailto:beirat@example.org');
	});

	it('lists the admin guides for an admin and asks the identity for the contact', async () => {
		const { host, http } = render(HelpOverviewPage, ADMIN_ME);
		http
			.expectOne(API_PATHS.identity)
			.flush({ address: 'Musterstraße 1', contactEmail: 'beirat@example.org' });
		await TestBed.inject(ApplicationRef).whenStable();

		expect(links(host)).toContain('/hilfe/admin-invite');
		expect(links(host)).toContain('/hilfe/settings-language');
		expect(links(host)).toContain('mailto:beirat@example.org');
	});

	it('hides the admin guides from a board member', async () => {
		const { host, http } = render(HelpOverviewPage, BOARD_ME);
		http.expectOne(API_PATHS.identity).flush({ address: 'x', contactEmail: 'beirat@example.org' });
		await TestBed.inject(ApplicationRef).whenStable();

		expect(links(host)).not.toContain('/hilfe/admin-invite');
	});

	it('says to ask in person when the contact address cannot be loaded', async () => {
		const { host, http } = render(HelpOverviewPage, null);
		http
			.expectOne(API_PATHS.contact)
			.flush({ error: 'x' }, { status: 503, statusText: 'Service Unavailable' });
		await TestBed.inject(ApplicationRef).whenStable();

		expect(links(host).some((href) => href.startsWith('mailto:'))).toBe(false);
		expect(host.textContent).toContain('Sprich bitte jemanden aus dem Verwaltungsbeirat an.');
		// The warning stays, with or without an address.
		expect(host.textContent).toContain('Gib niemandem dein Passwort');
	});

	it('renders the steps of a guide as an ordered list, with related guides and terms', async () => {
		const { host, http } = render(GuidePage, null, 'sign-in-passkey');
		http.expectOne(API_PATHS.contact).flush({ contactEmail: 'beirat@example.org' });
		await TestBed.inject(ApplicationRef).whenStable();

		expect(host.querySelector('h1')?.textContent).toBe('Mit Passkey anmelden');
		expect(host.querySelectorAll('ol li')).toHaveLength(3);
		expect(links(host)).toContain('/hilfe/sign-in-authenticator');
		expect(links(host)).toContain('/hilfe/begriffe#passkey');
	});

	it('shows the screenshot of a step in the shown language, lazily and with its size', async () => {
		const { host, http } = render(GuidePage, null, 'sign-in-passkey');
		http.expectOne(API_PATHS.contact).flush({ contactEmail: 'beirat@example.org' });
		await TestBed.inject(ApplicationRef).whenStable();

		const images = host.querySelectorAll('ol li img');

		expect(images).toHaveLength(1);

		const [image] = images;

		const attributes = ['src', 'loading', 'width', 'height'].map((name) => [
			name,
			image.getAttribute(name),
		]);

		expect(Object.fromEntries(attributes)).toStrictEqual({
			height: '800',
			loading: 'lazy',
			src: '/help/de/sign-in-passkey-2.png',
			width: '1280',
		});
		expect(image.getAttribute('alt')).toContain('Mit Passkey anmelden');
	});

	it('leaves a related guide out when the person may not open it', async () => {
		const { host, http } = render(GuidePage, BOARD_ME, 'settings-security');
		http.expectOne(API_PATHS.identity).flush({ address: 'x', contactEmail: 'beirat@example.org' });
		await TestBed.inject(ApplicationRef).whenStable();

		expect(links(host)).toContain('/hilfe/sign-in-passkey');
		expect(host.querySelector('h1')?.textContent).toBe('Weitere Zugänge einrichten');
	});

	it('shows a visitor the public terms only', async () => {
		const { host, http } = render(GlossaryPage, null);
		http.expectOne(API_PATHS.contact).flush({ contactEmail: 'beirat@example.org' });
		await TestBed.inject(ApplicationRef).whenStable();

		// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- DOM types are mutable
		expect([...host.querySelectorAll('dt')].map((term) => term.textContent)).toStrictEqual([
			'Authenticator-App',
			'Passkey',
		]);
	});
});
