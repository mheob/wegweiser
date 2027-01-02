/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_PATHS, type MaintenanceDetail, type MaintenanceInput } from '@wegweiser/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { AttachmentUploads } from '#/files/attachment-uploads';
import { MaintenanceApi } from '#/maintenance/maintenance-api';
import { exampleDate, exampleEntry } from '#/maintenance/testing/example-maintenance';
import { ProvidersApi } from '#/providers/providers-api';

const LIST_URL = API_PATHS.maintenance;
const PEOPLE_URL = `${LIST_URL}/people`;
const ENTRY = exampleEntry(1);
const URL = `${LIST_URL}/${ENTRY.id}`;
const DATE = exampleDate(1).id;
const DETAIL: MaintenanceDetail = {
	...ENTRY,
	confirmations: [],
	filesEnabled: true,
	history: [],
	reopenableDateId: null,
};
const INPUT: MaintenanceInput = {
	announceDays: null,
	interval: { count: 1, unit: 'year' },
	kind: 'maintenance',
	name: 'Wartung Aufzug 1',
	note: null,
	performer: 'board',
	place: 'Aufzug 1',
	providerId: null,
	reportExpected: true,
	responsibleIds: [],
};
const EXECUTION = {
	doneOn: '2027-01-02',
	note: null,
	participants: null,
	reportSeen: false,
	result: 'no_findings',
} as const;
const FORBIDDEN = { status: 403, statusText: 'Forbidden' };

/** A component that holds an entry, as its page does. */
@Component({ selector: 'app-entry-owner', template: '' })
class EntryOwner {
	public readonly entry = inject(MaintenanceApi).entry(signal(ENTRY.id));
}

async function settle(): Promise<void> {
	await TestBed.inject(ApplicationRef).whenStable();
}

describe(MaintenanceApi, () => {
	let http: HttpTestingController;
	let api: MaintenanceApi;
	let session: FakeSession;

	beforeEach(() => {
		session = new FakeSession(BOARD_ME);
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: SessionStore, useValue: session },
			],
		});
		http = TestBed.inject(HttpTestingController);
		api = TestBed.inject(MaintenanceApi);
	});

	afterEach(() => {
		http.verify();
	});

	function answerLists(): void {
		http.expectOne(LIST_URL).flush({ entries: [ENTRY] });
		http.expectOne(PEOPLE_URL).flush({ people: [] });
	}

	/** @returns The resource of one entry, loaded with the list and the people. */
	async function load(): Promise<EntryOwner['entry']> {
		const { entry } = TestBed.createComponent(EntryOwner).componentInstance;
		TestBed.tick();
		answerLists();
		http.expectOne(URL).flush(DETAIL);
		await settle();
		return entry;
	}

	async function loadedAgain(): Promise<void> {
		TestBed.tick();
		answerLists();
		http.expectOne(URL).flush(DETAIL);
		await settle();
	}

	it.each([
		['POST', '', async () => api.create({ ...INPUT, due: '2027-03-31' })],
		['PUT', `/${ENTRY.id}`, async () => api.update(ENTRY.id, { ...INPUT, revision: 1 })],
		['POST', `/${ENTRY.id}/end`, async () => api.end(ENTRY.id, { revision: 1 })],
		[
			'POST',
			`/${ENTRY.id}/resume`,
			async () => api.resume(ENTRY.id, { due: '2027-03-31', revision: 1 }),
		],
		['DELETE', `/${ENTRY.id}`, async () => api.remove(ENTRY.id, { revision: 1 })],
		[
			'PUT',
			`/dates/${DATE}/due`,
			async () => api.moveDue(DATE, { due: '2027-03-31', revision: 1 }),
		],
		[
			'PUT',
			`/dates/${DATE}/appointment`,
			async () => api.setAppointment(DATE, { appointment: null, revision: 1 }),
		],
		[
			'PUT',
			`/dates/${DATE}/outage`,
			async () => api.setOutage(DATE, { outage: null, revision: 1 }),
		],
		[
			'PUT',
			`/dates/${DATE}/announced`,
			async () => api.setAnnounced(DATE, { on: null, revision: 1 }),
		],
		[
			'POST',
			`/dates/${DATE}/done`,
			async () => api.done(DATE, { ...EXECUTION, next: null, revision: 1 }),
		],
		[
			'POST',
			`/dates/${DATE}/drop`,
			async () => api.drop(DATE, { next: null, reason: 'x', revision: 1 }),
		],
		['PUT', `/dates/${DATE}/record`, async () => api.correct(DATE, { ...EXECUTION, revision: 1 })],
		['PUT', `/dates/${DATE}/report`, async () => api.setReport(DATE, { revision: 1, seen: true })],
		['POST', `/dates/${DATE}/reopen`, async () => api.reopen(DATE, { revision: 1 })],
		['POST', `/${ENTRY.id}/past`, async () => api.addPast(ENTRY.id, { ...EXECUTION, revision: 1 })],
		[
			'POST',
			`/${ENTRY.id}/weeks/confirm`,
			async () =>
				api.confirmWeeks(ENTRY.id, {
					revision: 1,
					weeks: [{ note: null, result: 'no_findings', week: '2027-03-01' }],
				}),
		],
		[
			'POST',
			`/${ENTRY.id}/weeks/drop`,
			async () => api.dropWeeks(ENTRY.id, { reason: 'x', revision: 1, weeks: ['2027-03-01'] }),
		],
		[
			'POST',
			`/${ENTRY.id}/weeks/reset`,
			async () => api.resetWeeks(ENTRY.id, { revision: 1, weeks: ['2027-03-01'] }),
		],
	] as const)('sends %s %s and loads everything again', async (method, path, send) => {
		await load();

		const sent = send();
		// A deletion reads no body and a creation only the id, so the detail serves all of them.
		http.expectOne({ method, url: `${LIST_URL}${path}` }).flush(DETAIL);

		await expect(sent).resolves.toMatchObject({ ok: true });

		await loadedAgain();
	});

	it('says that a date which is gone was changed meanwhile, and loads again', async () => {
		await load();

		const sent = api.setReport(DATE, { revision: 1, seen: true });
		http
			.expectOne(`${LIST_URL}/dates/${DATE}/report`)
			.flush({ error: 'not_found' }, { status: 404, statusText: 'Not Found' });

		await expect(sent).resolves.toStrictEqual({ error: 'maintenance_changed', ok: false });

		await loadedAgain();
	});

	it('loads again after an answer that shows the page is old', async () => {
		await load();

		const sent = api.update(ENTRY.id, { ...INPUT, revision: 1 });
		http
			.expectOne(URL)
			.flush({ error: 'maintenance_changed' }, { status: 409, statusText: 'Conflict' });

		await expect(sent).resolves.toStrictEqual({ error: 'maintenance_changed', ok: false });

		await loadedAgain();
	});

	it('loads the providers again when a choice is refused', async () => {
		await load();
		TestBed.inject(ProvidersApi);
		TestBed.tick();
		http.expectOne(API_PATHS.providers).flush({ providers: [] });
		await settle();

		const sent = api.update(ENTRY.id, { ...INPUT, revision: 1 });
		http.expectOne(URL).flush({ error: 'not_assignable' }, { status: 409, statusText: 'Conflict' });

		await expect(sent).resolves.toStrictEqual({ error: 'not_assignable', ok: false });

		TestBed.tick();
		http.expectOne(API_PATHS.providers).flush({ providers: [] });
		await loadedAgain();
	});

	it('loads the entry again after a refused file request', async () => {
		await load();

		const report = new File(['x'], 'bericht.pdf', { type: 'application/pdf' });
		TestBed.inject(AttachmentUploads).add({ id: DATE, kind: 'maintenance' }, [report]);
		const announce = await vi.waitFor(() => http.expectOne(`${LIST_URL}/dates/${DATE}/files`));
		announce.flush({ error: 'maintenance_date_closed' }, { status: 409, statusText: 'Conflict' });
		const list = await vi.waitFor(() => {
			TestBed.tick();
			return http.expectOne(LIST_URL);
		});
		list.flush({ entries: [ENTRY] });
		http.expectOne(PEOPLE_URL).flush({ people: [] });
		const again = http.expectOne(URL);
		again.flush(DETAIL);
		await settle();

		expect(again.request.method).toBe('GET');
	});

	it('reads the latest state of an entry beside the resources', async () => {
		await load();

		const latest = api.latest(ENTRY.id);
		http.expectOne(URL).flush(DETAIL);

		await expect(latest).resolves.toStrictEqual({ ok: true, value: DETAIL });
	});

	it('clears everything after a 403 and asks again', async () => {
		const entry = await load();

		const sent = api.end(ENTRY.id, { revision: 1 });
		http.expectOne(`${URL}/end`).flush({ error: 'forbidden' }, FORBIDDEN);
		await sent;

		expect([api.entries.value(), entry.value()]).toStrictEqual([undefined, undefined]);

		TestBed.tick();
		http.expectOne(LIST_URL).flush({ error: 'forbidden' }, FORBIDDEN);
		http.expectOne(PEOPLE_URL).flush({ error: 'forbidden' }, FORBIDDEN);
		http.expectOne(URL).flush({ error: 'forbidden' }, FORBIDDEN);
		await settle();
	});

	it('drops what it held with the account, and asks nothing without the permission', async () => {
		const entry = await load();

		session.set(ADMIN_ME);
		TestBed.tick();
		await settle();

		expect(api.entries.value()).toBeUndefined();
		expect(api.people.value()).toBeUndefined();
		expect(entry.value()).toBeUndefined();
	});
});
