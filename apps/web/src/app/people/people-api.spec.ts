import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { InviteRequest } from '@wegweiser/shared';
import { API_PATHS } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { PeopleApi } from '#/people/people-api';

const ERIKA_ID = '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11';
const LIST = {
	people: [
		{
			email: 'erika@example.org',
			id: ERIKA_ID,
			invitationExpiresAt: null,
			locale: 'de',
			name: 'Erika Beispiel',
			roles: ['board'],
			state: 'active',
		},
	],
};
const LINK = {
	expiresAt: '2027-01-08T10:00:00.000Z',
	link: 'https://beirat.example.org/einladung#abc',
	mailSent: false,
};
const INVITE: InviteRequest = {
	email: 'max@example.org',
	name: 'Max Muster',
	roles: ['property_management'],
};

/** Runs the pending effects, so the resource sends its request. */
function start(): void {
	TestBed.tick();
}

/** Waits until the resource has taken the answer. */
async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

describe(PeopleApi, () => {
	let http: HttpTestingController;
	let api: PeopleApi;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
		api = TestBed.inject(PeopleApi);
	});

	afterEach(() => {
		http.verify();
	});

	it('parses the list', async () => {
		start();
		http.expectOne(API_PATHS.users).flush(LIST);
		await settle();

		expect(api.people.value()?.people[0]?.name).toBe('Erika Beispiel');
	});

	it('returns the error code of a refused change', async () => {
		const result = api.setRoles(ERIKA_ID, ['board']);
		http
			.expectOne(`${API_PATHS.users}/${ERIKA_ID}/roles`)
			.flush({ error: 'last_admin' }, { status: 409, statusText: 'Conflict' });

		await expect(result).resolves.toStrictEqual({ error: 'last_admin', ok: false });
	});

	it('rejects a body that does not match the schema', async () => {
		const result = api.invite(INVITE);
		http.expectOne(API_PATHS.users).flush({ link: 'not-a-link' });

		await expect(result).resolves.toStrictEqual({ error: 'request_failed', ok: false });
	});

	it('maps an answer without a known code to request_failed', async () => {
		const result = api.deactivate(ERIKA_ID);
		http
			.expectOne(`${API_PATHS.users}/${ERIKA_ID}/deactivate`)
			.flush('<html></html>', { status: 502, statusText: 'Bad Gateway' });

		await expect(result).resolves.toStrictEqual({ error: 'request_failed', ok: false });
	});

	it('returns the link of an invitation and reloads the list', async () => {
		start();
		http.expectOne(API_PATHS.users).flush(LIST);
		await settle();

		const result = api.invite(INVITE);
		const request = http.expectOne(API_PATHS.users);

		expect(request.request.method).toBe('POST');
		expect(request.request.body).toStrictEqual(INVITE);

		request.flush(LINK);

		await expect(result).resolves.toStrictEqual({ ok: true, value: LINK });

		start();
		http.expectOne(API_PATHS.users).flush(LIST);
	});

	it('sends the language of the invitation in the body, and none when there is none', async () => {
		const withLanguage = api.invite({ ...INVITE, locale: 'en' });
		const first = http.expectOne(API_PATHS.users);

		expect(first.request.body).toStrictEqual({ ...INVITE, locale: 'en' });

		first.flush(LINK);
		await withLanguage;
		const without = api.invite(INVITE);
		const second = http.expectOne(API_PATHS.users);

		expect(second.request.body).not.toHaveProperty('locale');

		second.flush(LINK);
		await without;
		start();
		for (const request of http.match(API_PATHS.users)) request.flush(LIST);
	});

	it('sends the reason of a deletion', async () => {
		const result = api.anonymize(ERIKA_ID, 'Löschantrag vom 03.02.2027');
		const request = http.expectOne(`${API_PATHS.users}/${ERIKA_ID}/anonymize`);

		expect(request.request.method).toBe('POST');
		expect(request.request.body).toStrictEqual({ reason: 'Löschantrag vom 03.02.2027' });

		request.flush(null, { status: 204, statusText: 'No Content' });

		await expect(result).resolves.toStrictEqual({ ok: true, value: undefined });
	});

	it.each([
		['reset', 'reset'],
		['reactivate', 'reactivate'],
	] as const)('posts %s and returns the link', async (method, path) => {
		const result = api[method](ERIKA_ID);
		const request = http.expectOne(`${API_PATHS.users}/${ERIKA_ID}/${path}`);

		expect(request.request.method).toBe('POST');

		request.flush(LINK);

		await expect(result).resolves.toStrictEqual({ ok: true, value: LINK });
	});
});
