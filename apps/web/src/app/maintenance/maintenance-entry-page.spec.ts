/* oxlint-disable vitest/max-expects -- each test walks through one flow */
/* oxlint-disable max-lines -- every rule of the page is checked here */
/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { addDays, API_PATHS, type MaintenanceDetail } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { AttachmentUploads } from '#/files/attachment-uploads';
import { MaintenanceApi } from '#/maintenance/maintenance-api';
import { MaintenanceEntryPage } from '#/maintenance/maintenance-entry-page';
import { doneDate, exampleDate, exampleDetail } from '#/maintenance/testing/example-maintenance';
import { todayInBerlin } from '#/tasks/due-date';
import { LostSaves } from '#/tasks/lost-saves';
import { settled } from '#/tasks/testing/settled';

const TODAY = todayInBerlin(new Date());
const OPEN = exampleDate(1, { due: addDays(TODAY, 40) });
const DONE = doneDate(2, addDays(TODAY, -30), { originalDue: addDays(TODAY, -40) });
const DETAIL = exampleDetail({ dates: [OPEN, DONE], reopenableDateId: DONE.id, revision: 4 });
const URL = `${API_PATHS.maintenance}/${DETAIL.id}`;
const dateUrl = (id: string, action: string): string =>
	`${API_PATHS.maintenance}/dates/${id}/${action}`;
const CONFLICT = { status: 409, statusText: 'Conflict' };
const NOT_FOUND = { status: 404, statusText: 'Not Found' };
const BAD_REQUEST = { status: 400, statusText: 'Bad Request' };
const SERVER_ERROR = { status: 500, statusText: 'Internal Server Error' };
const OUTAGE = { from: { date: '2030-04-14', time: null }, text: 'Aufzug 2', until: null };

@Component({ selector: 'app-stub', template: '' })
class Stub {}

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	if (!this.open) return;
	this.open = false;
	this.dispatchEvent(new Event('close'));
}

/** Lets changes reach the page and the requests leave. */
async function turn(): Promise<void> {
	await settled();
	TestBed.tick();
	await settled();
	TestBed.tick();
}

const textOf = (element: Element | null): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

describe(MaintenanceEntryPage, () => {
	let http: HttpTestingController;
	let session: FakeSession;
	let host: HTMLElement;

	beforeEach(() => {
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
		session = new FakeSession(BOARD_ME);
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([
					{ component: MaintenanceEntryPage, path: 'wartung/:id' },
					{ component: Stub, path: 'wartung' },
				]),
				{ provide: SessionStore, useValue: session },
			],
		});
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		vi.useRealTimers();
		document.body.replaceChildren();
	});

	/** @param detail - What the reads that wait are answered with. */
	async function answer(detail: MaintenanceDetail = DETAIL): Promise<void> {
		await turn();
		const bodies = new Map<string, object>([
			[URL, detail],
			[API_PATHS.maintenance, { entries: [] }],
			[`${API_PATHS.maintenance}/people`, { people: [] }],
			[API_PATHS.providers, { providers: [] }],
		]);
		for (const request of http.match(({ method }) => method === 'GET')) {
			const body = bodies.get(request.request.url);
			if (!request.cancelled && body !== undefined) request.flush(body);
		}
		await turn();
	}

	async function open(detail: MaintenanceDetail = DETAIL): Promise<void> {
		const harness = await RouterTestingHarness.create();
		await harness.navigateByUrl(`/wartung/${DETAIL.id}`);
		await answer(detail);
		host = harness.routeNativeElement ?? document.body;
		document.body.append(host);
	}

	const find = (selector: string): HTMLElement | null => host.querySelector(selector);

	async function click(selector: string): Promise<void> {
		const element = find(selector);
		assert(element, `no ${selector}`);
		element.focus();
		element.click();
		await turn();
	}

	async function type(selector: string, value: string): Promise<void> {
		const field = find(selector);
		assert(
			field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement,
			`no field ${selector}`,
		);
		field.value = value;
		field.dispatchEvent(new Event('input'));
		await turn();
	}

	const valueOf = (selector: string): string => {
		const field = find(selector);
		assert(
			field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement,
			`no field ${selector}`,
		);
		return field.value;
	};

	const dialog = (): Element | null => find('#entry-dialog');
	const status = (): string => textOf(find('#entry-status'));

	/**
	 * @param url - Where the one change goes.
	 * @returns It, still to be answered.
	 */
	const sent = (url: string): ReturnType<HttpTestingController['expectOne']> =>
		http.expectOne((request) => request.url === url && request.method !== 'GET');

	it('shows the fields, the open date, then the log, newest first', async () => {
		const older = doneDate(3, addDays(TODAY, -400), { result: 'defect' });
		await open({ ...DETAIL, dates: [OPEN, DONE, older] });

		expect(textOf(find('h1'))).toBe('Wartung Aufzug 1');
		expect([...host.querySelectorAll('h2')].map((heading) => textOf(heading))).toStrictEqual([
			'Angaben',
			'Nächster Termin',
			'Protokoll',
			'Verlauf',
		]);
		expect(
			[...host.querySelectorAll('app-log-record .log-record__head h3')].map(({ id }) => id),
		).toStrictEqual([`record-${DONE.id}`, `record-${older.id}`]);
		expect(textOf(find('app-log-record'))).toContain('Erledigt laut HV');
		expect(textOf(find('app-log-record'))).toContain('verspätet');
		expect(find('#entry-delete')).toBeNull();
	});

	it('offers deleting only without a log, and asks first', async () => {
		await open({ ...DETAIL, dates: [OPEN], reopenableDateId: null });
		await click('#entry-delete');

		expect(textOf(find('dialog'))).toContain('Der Eintrag wird endgültig gelöscht.');

		await click('#confirm-action');
		const request = sent(URL);

		expect([request.request.method, request.request.body]).toStrictEqual([
			'DELETE',
			{ revision: 4 },
		]);

		request.flush(null, { status: 204, statusText: 'No Content' });
		await turn();

		expect(TestBed.inject(Router).url).toBe('/wartung');
	});

	it('records as done, with today, the suggestion and the skipped dates, and sends once', async () => {
		const detail = {
			...DETAIL,
			dates: [exampleDate(1, { due: '2026-01-31' })],
			interval: { count: 1, unit: 'month' as const },
			rhythmStart: '2026-01-31',
		};
		await open(detail);
		await click('#open-done');

		expect(valueOf('#close-day')).toBe(TODAY);
		expect(textOf(dialog())).toContain('Diese Termine gelten als nicht erledigt: 28.02.2026');

		await type('#close-day', '2026-02-02');

		expect(valueOf('#close-next')).toBe('2026-02-28');
		expect(textOf(dialog())).not.toContain('nicht erledigt:');

		await click('#close-result-no_findings');
		await type('#close-note', 'Alles in Ordnung.');
		await click('#entry-dialog-submit');
		await click('#entry-dialog-submit');
		const request = sent(dateUrl(OPEN.id, 'done'));

		expect(request.request.body).toStrictEqual({
			doneOn: '2026-02-02',
			next: '2026-02-28',
			note: 'Alles in Ordnung.',
			participants: null,
			reportSeen: false,
			result: 'no_findings',
			revision: 4,
		});

		const done = doneDate(1, '2026-02-02', { originalDue: '2026-01-31' });
		const next = exampleDate(5, { due: '2026-02-28' });
		request.flush({ ...detail, dates: [next, done], revision: 5 });
		await turn();

		expect(dialog()).toBeNull();
		expect(status()).toBe('Als erledigt eingetragen.');
		expect(document.activeElement?.id).toBe(`record-${done.id}`);
	});

	it('asks for the result and stays open', async () => {
		await open();
		await click('#open-done');
		await click('#entry-dialog-submit');

		expect(textOf(dialog())).toContain('Bitte ein Ergebnis wählen.');
		expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true');

		http.expectNone(({ method }) => method === 'POST');
	});

	it('asks for the report only when one is expected', async () => {
		await open({ ...DETAIL, reportExpected: false });
		await click('#open-done');

		expect(find('#close-seen')).toBeNull();
	});

	it('keeps what was typed through a conflict and saves with the new state', async () => {
		await open();
		await click('#open-done');
		await click('#close-result-defect');
		await type('#close-note', 'Seil prüfen.');
		await click('#entry-dialog-submit');
		sent(dateUrl(OPEN.id, 'done')).flush({ error: 'maintenance_changed' }, CONFLICT);
		await answer({ ...DETAIL, revision: 6 });

		expect(textOf(dialog())).toContain('inzwischen geändert. Deine Eingaben stehen noch hier.');
		expect(valueOf('#close-note')).toBe('Seil prüfen.');

		await click('#entry-dialog-submit');

		expect(sent(dateUrl(OPEN.id, 'done')).request.body).toMatchObject({
			note: 'Seil prüfen.',
			revision: 6,
		});
	});

	it('says that the date was closed meanwhile', async () => {
		await open();
		await click('#open-done');
		await click('#close-result-defect');
		await click('#entry-dialog-submit');
		sent(dateUrl(OPEN.id, 'done')).flush({ error: 'not_found' }, NOT_FOUND);
		await answer({ ...DETAIL, dates: [DONE], revision: 6 });

		expect(textOf(dialog())).toContain('Dieser Termin wurde inzwischen abgeschlossen');
	});

	it('drops with a reason and the next date', async () => {
		await open();
		await click('#open-drop');
		await click('#entry-dialog-submit');

		expect(textOf(dialog())).toContain('Bitte einen Grund eingeben');

		await type('#close-reason', 'Umbau');
		const next = valueOf('#close-next');
		await click('#entry-dialog-submit');

		expect(sent(dateUrl(OPEN.id, 'drop')).request.body).toStrictEqual({
			next,
			reason: 'Umbau',
			revision: 4,
		});
	});

	it('asks before typed values are lost', async () => {
		await open();
		await click('#open-drop');
		await type('#close-reason', 'Umbau');
		await click('#entry-dialog-cancel');

		expect(textOf(host)).toContain('Eingaben verwerfen?');

		await click('#confirm-action');

		expect(dialog()).toBeNull();
		expect(document.activeElement?.id).toBe('open-drop');
	});

	it('moves the due date and shows the original one', async () => {
		await open();
		await click('#open-due');
		await type('#date-day', '2030-05-01');
		await click('#entry-dialog-submit');
		const request = sent(dateUrl(OPEN.id, 'due'));

		expect(request.request.body).toStrictEqual({ due: '2030-05-01', revision: 4 });

		request.flush({
			...DETAIL,
			dates: [{ ...OPEN, due: '2030-05-01' }, DONE],
			revision: 5,
		});
		await turn();

		expect(textOf(find('app-open-date'))).toContain('01.05.2030');
		expect(textOf(find('app-open-date'))).toContain('ursprünglich fällig bis');
		expect(status()).toBe('Der Termin ist verschoben.');
		expect(document.activeElement?.id).toBe('open-due');
	});

	it('says when to announce the outage, ticks it off, and says when the tick was removed', async () => {
		const outage = { from: { date: '2030-04-14', time: null }, text: 'Aufzug 2', until: null };
		const planned = { ...OPEN, outage };
		const detail = { ...DETAIL, announceDays: 7, dates: [planned] };
		await open(detail);

		expect(textOf(find('app-open-date'))).toContain('Ankündigen bis 07.04.2030');

		await click('#open-announced');
		const request = sent(dateUrl(OPEN.id, 'announced'));

		expect(request.request.body).toStrictEqual({ on: TODAY, revision: 4 });

		const announced = { ...detail, dates: [{ ...planned, announcedOn: TODAY }], revision: 5 };
		request.flush(announced);
		await turn();

		expect(find('#open-announced')).toHaveProperty('checked', true);

		await click('#open-appointment');
		await type('#date-day', '2030-05-14');
		await click('#entry-dialog-submit');
		sent(dateUrl(OPEN.id, 'appointment')).flush({
			...detail,
			announcementReset: true,
			revision: 6,
		});
		await turn();

		expect(textOf(find('#entry-notice'))).toContain('Bitte kündigt ihn neu an');
		expect(find('#open-announced')).toHaveProperty('checked', false);
	});

	it('records an outage', async () => {
		await open();
		await click('#open-outage');
		await type('#outage-from', '2030-04-14');
		await type('#outage-text', 'Aufzug 2');
		await click('#entry-dialog-submit');

		expect(sent(dateUrl(OPEN.id, 'outage')).request.body).toStrictEqual({
			outage: { from: { date: '2030-04-14', time: null }, text: 'Aufzug 2', until: null },
			revision: 4,
		});
	});

	it('turns "done according to the HV" into "report seen"', async () => {
		await open();
		await click(`#record-report-${DONE.id}`);
		const request = sent(dateUrl(DONE.id, 'report'));

		expect(request.request.body).toStrictEqual({ revision: 4, seen: true });

		request.flush({
			...DETAIL,
			dates: [OPEN, { ...DONE, reportSeenAt: '2027-01-02T10:00:00.000Z' }],
		});
		await turn();

		expect(textOf(find('app-log-record'))).toContain('Bericht gesehen');
		expect(textOf(find('app-log-record'))).not.toContain('Erledigt laut HV');
		expect(find(`#record-report-${DONE.id}`)).toBeNull();
		expect(document.activeElement?.id).toBe(`record-${DONE.id}`);
	});

	it('corrects a record and records an earlier one', async () => {
		await open();
		await click(`#record-correct-${DONE.id}`);
		await type('#close-note', 'Nachtrag');
		await click('#entry-dialog-submit');

		const correction = sent(dateUrl(DONE.id, 'record'));

		expect(correction.request.body).toMatchObject({
			doneOn: DONE.doneOn,
			note: 'Nachtrag',
			revision: 4,
		});

		correction.flush(DETAIL);
		await turn();

		expect(document.activeElement?.id).toBe(`record-${DONE.id}`);

		await click('#log-past');
		await type('#close-day', '2010-05-01');

		expect(textOf(dialog())).toContain('mehr als zehn Jahre zurück');

		await click('#close-result-no_findings');
		await click('#entry-dialog-submit');

		expect(sent(`${URL}/past`).request.body).toMatchObject({ doneOn: '2010-05-01' });
	});

	it('takes back only the reopenable closing, after saying what is deleted', async () => {
		const older = doneDate(3, addDays(TODAY, -400));
		await open({ ...DETAIL, dates: [OPEN, DONE, older] });

		expect(find(`#record-reopen-${older.id}`)).toBeNull();

		const uploads = TestBed.inject(AttachmentUploads);
		const discard = vi.spyOn(uploads, 'discard');
		const giveUp = vi.spyOn(uploads, 'giveUp');
		await click(`#record-reopen-${DONE.id}`);

		expect(textOf(find('dialog'))).toContain('alle Dateien dieser Durchführung werden gelöscht');

		await click('#confirm-action');
		sent(dateUrl(DONE.id, 'reopen')).flush({
			...DETAIL,
			dates: [{ ...DONE, doneOn: null, state: 'open' }, older],
			reopenableDateId: null,
			revision: 5,
		});
		await turn();

		expect(discard).toHaveBeenCalledWith({ id: DONE.id, kind: 'maintenance' });
		expect(giveUp).not.toHaveBeenCalled();
		expect(status()).toBe('Der Termin ist wieder offen.');
		expect(document.activeElement?.id).toBe('open-date-title');
	});

	it('hands on the uploads and says so when a date is no longer done after a reload', async () => {
		await open();
		const giveUp = vi.spyOn(TestBed.inject(AttachmentUploads), 'giveUp');
		await click(`#record-report-${DONE.id}`);
		sent(dateUrl(DONE.id, 'report')).flush({ error: 'maintenance_date_closed' }, CONFLICT);
		await answer({ ...DETAIL, dates: [OPEN], reopenableDateId: null });

		expect(giveUp).toHaveBeenCalledWith({ id: DONE.id, kind: 'maintenance' });
		expect(textOf(host)).toContain('steht nicht mehr als erledigt im Protokoll');
		expect(textOf(host)).toContain('Dieser Termin wurde inzwischen abgeschlossen oder wieder');
	});

	it('ends after a question and resumes with a new date', async () => {
		await open();
		await click('#entry-end');
		await click('#confirm-action');
		const ended = { ...DETAIL, dates: [DONE], endedAt: '2027-01-02T10:00:00.000Z', revision: 5 };
		const request = sent(`${URL}/end`);

		expect(request.request.body).toStrictEqual({ revision: 4 });

		request.flush(ended);
		await turn();

		expect(find('app-open-date')).toBeNull();
		expect(textOf(find('#entry-end'))).toBe('Fortsetzen');
		expect(document.activeElement?.id).toBe('entry-end');

		await click('#entry-end');
		await type('#date-day', '2030-01-01');
		await click('#entry-dialog-submit');

		expect(sent(`${URL}/resume`).request.body).toStrictEqual({ due: '2030-01-01', revision: 5 });
	});

	it('keeps a refused action for later when the page was left', async () => {
		await open();
		await click('#open-drop');
		await type('#close-reason', 'Umbau');
		await click('#entry-dialog-submit');
		const request = sent(dateUrl(OPEN.id, 'drop'));
		await TestBed.inject(Router).navigateByUrl('/wartung');
		await turn();
		request.flush({ error: 'maintenance_changed' }, CONFLICT);
		await turn();

		expect(TestBed.inject(LostSaves).own()).toStrictEqual([
			{
				account: BOARD_ME.id,
				code: 'maintenance_changed',
				field: 'Termin entfällt',
				name: 'Wartung Aufzug 1',
				reason: 'maintenance.lost.changed',
				text: 'Umbau',
			},
		]);
	});

	it('lets untouched fields of a correction follow what someone else saved', async () => {
		await open();
		await click(`#record-correct-${DONE.id}`);
		await type('#close-note', 'Nachtrag');
		await click('#entry-dialog-submit');
		sent(dateUrl(DONE.id, 'record')).flush({ error: 'maintenance_changed' }, CONFLICT);
		const theirs = {
			...DONE,
			note: 'Von jemand anderem',
			participants: 'Max Muster',
			reportSeenAt: '2027-01-02T10:00:00.000Z',
			result: 'defect' as const,
		};
		await answer({ ...DETAIL, dates: [OPEN, theirs], revision: 6 });

		expect(valueOf('#close-participants')).toBe('Max Muster');
		expect(valueOf('#close-note')).toBe('Nachtrag');

		await click('#entry-dialog-submit');

		expect(sent(dateUrl(DONE.id, 'record')).request.body).toMatchObject({
			note: 'Nachtrag',
			participants: 'Max Muster',
			reportSeen: true,
			result: 'defect',
			revision: 6,
		});
	});

	it('lets untouched fields of an outage follow what someone else saved', async () => {
		await open({ ...DETAIL, dates: [{ ...OPEN, outage: OUTAGE }, DONE] });
		await click('#open-outage');
		await type('#outage-text', 'Aufzug 3');
		await click('#entry-dialog-submit');
		sent(dateUrl(OPEN.id, 'outage')).flush({ error: 'maintenance_changed' }, CONFLICT);
		const theirs = { ...OUTAGE, from: { date: '2030-04-20', time: null } };
		await answer({ ...DETAIL, dates: [{ ...OPEN, outage: theirs }, DONE], revision: 6 });
		await click('#entry-dialog-submit');

		expect(sent(dateUrl(OPEN.id, 'outage')).request.body).toStrictEqual({
			outage: { ...theirs, text: 'Aufzug 3' },
			revision: 6,
		});
	});

	it('lets the untouched day of an appointment follow what someone else saved', async () => {
		const planned = { ...OPEN, appointment: { date: '2030-05-14', time: null } };
		await open({ ...DETAIL, dates: [planned, DONE] });
		await click('#open-appointment');
		await type('#date-time', '09:00');
		await click('#entry-dialog-submit');
		sent(dateUrl(OPEN.id, 'appointment')).flush({ error: 'maintenance_changed' }, CONFLICT);
		const theirs = { ...OPEN, appointment: { date: '2030-05-20', time: null } };
		await answer({ ...DETAIL, dates: [theirs, DONE], revision: 6 });
		await click('#entry-dialog-submit');

		expect(sent(dateUrl(OPEN.id, 'appointment')).request.body).toStrictEqual({
			appointment: { date: '2030-05-20', time: '09:00' },
			revision: 6,
		});
	});

	it.each([
		{ code: 'request_failed', status: SERVER_ERROR },
		{ code: 'invalid_request', status: BAD_REQUEST },
	])('keeps the revision of the form after $code', async ({ code, status: failure }) => {
		await open();
		await click(`#record-correct-${DONE.id}`);
		await type('#close-note', 'Nachtrag');
		await click('#entry-dialog-submit');
		sent(dateUrl(DONE.id, 'record')).flush({ error: code }, failure);
		await turn();
		TestBed.inject(MaintenanceApi).reload();
		await answer({ ...DETAIL, revision: 6 });
		await click('#entry-dialog-submit');

		expect(sent(dateUrl(DONE.id, 'record')).request.body).toMatchObject({ revision: 4 });
	});

	it.each([
		{ day: '', name: 'no day' },
		{ day: addDays(TODAY, 1), name: 'a day to come' },
		{ day: '1999-12-31', name: 'a day before 2000' },
	])('refuses to tick off the announcement with $name, and says why', async ({ day }) => {
		await open({ ...DETAIL, dates: [{ ...OPEN, outage: OUTAGE }, DONE] });
		await type('#open-announced-on', day);
		await click('#open-announced');

		http.expectNone(({ method }) => method !== 'GET');

		expect(textOf(find('#open-announced-on-error'))).toBe(
			'Bitte ein Datum zwischen 2000 und heute eingeben.',
		);
		expect(find('#open-announced-on-error wg-icon')).not.toBeNull();
		expect(find('#open-announced-on')?.getAttribute('aria-invalid')).toBe('true');
		expect(document.activeElement?.id).toBe('open-announced-on');

		await type('#open-announced-on', TODAY);

		expect(find('#open-announced-on-error')).toBeNull();

		await click('#open-announced');

		expect(sent(dateUrl(OPEN.id, 'announced')).request.body).toMatchObject({ on: TODAY });
	});

	it('takes the error of a day away once the day is right', async () => {
		await open();
		await click('#open-due');
		await type('#date-day', '');
		await click('#entry-dialog-submit');

		expect(find('#date-day-error')).not.toBeNull();

		await type('#date-day', '2030-05-01');

		expect(find('#date-day-error')).toBeNull();
		expect(find('#date-day')?.getAttribute('aria-invalid')).toBe('false');
	});

	it.each([
		{
			after: [{ ...DONE, doneOn: null, state: 'open' as const }],
			field: '#close-note',
			name: 'a correction of a date that was reopened',
			opener: `#record-correct-${DONE.id}`,
			url: dateUrl(DONE.id, 'record'),
		},
		{
			after: [DONE],
			field: '#date-time',
			name: 'an appointment for a date that was closed',
			opener: '#open-appointment',
			url: dateUrl(OPEN.id, 'appointment'),
		},
		{
			after: [DONE],
			field: '#outage-text',
			name: 'an outage for a date that was closed',
			opener: '#open-outage',
			url: dateUrl(OPEN.id, 'outage'),
		},
	])('does not offer to save again $name', async ({ after, field, opener, url }) => {
		const planned = {
			...OPEN,
			appointment: { date: '2030-05-14', time: null },
			outage: OUTAGE,
		};
		await open({ ...DETAIL, dates: [planned, DONE] });
		await click(opener);
		await type(field, '10:00');
		await click('#entry-dialog-submit');
		sent(url).flush({ error: 'maintenance_date_closed' }, CONFLICT);
		await answer({ ...DETAIL, dates: after, revision: 6 });

		expect(textOf(dialog())).toContain('lassen sich aber nicht mehr speichern');
		expect(textOf(dialog())).not.toContain('speichere dann noch einmal');
	});

	it('keeps a refused edit for later when the page was left', async () => {
		await open();
		await click('#entry-edit');
		await answer();
		await type('#maintenance-name', 'Aufzug neu');
		find('#maintenance-form form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		await turn();
		const request = sent(URL);
		await TestBed.inject(Router).navigateByUrl('/wartung');
		await turn();
		request.flush({ error: 'maintenance_changed' }, CONFLICT);
		await turn();

		expect(TestBed.inject(LostSaves).own()).toMatchObject([
			{
				account: BOARD_ME.id,
				code: 'maintenance_changed',
				name: 'Wartung Aufzug 1',
				reason: 'maintenance.lost.changed',
			},
		]);
		expect(TestBed.inject(LostSaves).own()[0]?.text).toContain('Aufzug neu');
	});

	it.each([
		{
			expected: 'Seil prüfen. · Erika Beispiel',
			fields: [
				['#close-note', 'Seil prüfen.'],
				['#close-participants', 'Erika Beispiel'],
			],
			opener: `#record-correct-${DONE.id}`,
			url: dateUrl(DONE.id, 'record'),
		},
		{
			expected: 'Aufzug 2 · 14.04.2030 08:00 · 15.04.2030',
			fields: [
				['#outage-from', '2030-04-14'],
				['#outage-from-time', '08:00'],
				['#outage-until', '2030-04-15'],
				['#outage-text', 'Aufzug 2'],
			],
			opener: '#open-outage',
			url: dateUrl(OPEN.id, 'outage'),
		},
	])('keeps all that was typed: $expected', async ({ expected, fields, opener, url }) => {
		await open();
		await click(opener);
		// In the order a person fills the form.
		// oxlint-disable-next-line no-await-in-loop -- one field after the other
		for (const [selector = '', value = ''] of fields) await type(selector, value);
		await click('#entry-dialog-submit');
		const request = sent(url);
		await TestBed.inject(Router).navigateByUrl('/wartung');
		await turn();
		request.flush({ error: 'maintenance_changed' }, CONFLICT);
		await turn();

		expect(TestBed.inject(LostSaves).own()[0]?.text).toBe(expected);
	});

	it('does not speak of another day when the outage was removed', async () => {
		const planned = { ...OPEN, announcedOn: TODAY, outage: OUTAGE };
		await open({ ...DETAIL, announceDays: 7, dates: [planned, DONE] });
		await click('#open-outage');
		await click('#entry-dialog-remove');
		sent(dateUrl(OPEN.id, 'outage')).flush({
			...DETAIL,
			announceDays: 7,
			announcementReset: true,
			revision: 5,
		});
		await turn();

		expect(textOf(find('#entry-notice'))).toContain('Das Häkchen bei „Angekündigt“ ist entfernt.');
		expect(textOf(find('#entry-notice'))).not.toContain('an einem anderen Tag');
	});

	it('has at most two actions in the head and still offers deleting', async () => {
		await open(exampleDetail({ dates: [OPEN], revision: 4 }));

		expect(host.querySelectorAll('.wg-pagehead__actions button')).toHaveLength(2);
		expect(find('#entry-delete')).not.toBeNull();
		expect(find('.wg-pagehead__actions #entry-delete')).toBeNull();
	});

	it('records that the report was seen with the closing', async () => {
		await open({ ...DETAIL, reportExpected: true });
		await click('#open-done');
		await click('#close-result-no_findings');
		await click('#close-seen');
		await click('#entry-dialog-submit');

		expect(sent(dateUrl(OPEN.id, 'done')).request.body).toMatchObject({ reportSeen: true });
	});

	it('says when the names are deleted and that it was on time', async () => {
		const record = doneDate(3, '2026-11-02', {
			originalDue: '2026-11-30',
			participants: 'Erika Beispiel',
		});
		await open({ ...DETAIL, dates: [OPEN, record] });

		expect(textOf(find('app-log-record'))).toContain('Die Namen werden nach dem 02.11.2036');
		expect(textOf(find('app-log-record'))).toContain('pünktlich');
	});

	it('shows the period of an outage in the log and when it was announced', async () => {
		const outage = {
			from: { date: '2026-03-02', time: '08:00' },
			text: 'Aufzug 2',
			until: { date: '2026-03-03', time: null },
		};
		await open({ ...DETAIL, dates: [OPEN, { ...DONE, announcedOn: '2026-02-20', outage }] });

		const record = textOf(find('app-log-record'));

		expect(record).toContain('Ausfall: 02.03.2026, 08:00 Uhr bis am 03.03.2026');
		expect(record).toContain('Aufzug 2');
		expect(record).toContain('Angekündigt am 20.02.2026');
	});

	it('keeps the day and the time of a lost appointment', async () => {
		await open();
		await click('#open-appointment');
		await type('#date-day', '2030-05-14');
		await type('#date-time', '09:00');
		await click('#entry-dialog-submit');
		const request = sent(dateUrl(OPEN.id, 'appointment'));
		await TestBed.inject(Router).navigateByUrl('/wartung');
		await turn();
		request.flush({ error: 'maintenance_changed' }, CONFLICT);
		await turn();

		expect(TestBed.inject(LostSaves).own()[0]?.text).toBe('2030-05-14 · 09:00');
	});

	it('marks the day of the announcement before it takes the focus', async () => {
		await open({ ...DETAIL, dates: [{ ...OPEN, outage: OUTAGE }, DONE] });
		await type('#open-announced-on', '');
		const marked: (string | null)[] = [];
		const field = find('#open-announced-on');
		field?.addEventListener('focus', () => {
			marked.push(field.getAttribute('aria-invalid'), field.getAttribute('aria-describedby'));
		});

		await click('#open-announced');

		expect(marked).toStrictEqual(['true', 'open-announced-on-error']);
	});

	/** @returns The entry, opened on the first of March; the next day has begun by now. */
	async function openOvernight(): Promise<MaintenanceDetail> {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2030-03-01T12:00:00Z'));
		const detail = { ...DETAIL, dates: [{ ...OPEN, outage: OUTAGE }, DONE] };
		await open(detail);

		expect(valueOf('#open-announced-on')).toBe('2030-03-01');

		vi.setSystemTime(new Date('2030-03-02T12:00:00Z'));
		return detail;
	}

	it('proposes the new day at the tick when left open overnight', async () => {
		await openOvernight();
		await click('#open-announced');

		expect(sent(dateUrl(OPEN.id, 'announced')).request.body).toMatchObject({ on: '2030-03-02' });
	});

	it('proposes the new day after a reload when left open overnight', async () => {
		const detail = await openOvernight();
		TestBed.inject(MaintenanceApi).reload();
		await answer({ ...detail, revision: 5 });

		expect(valueOf('#open-announced-on')).toBe('2030-03-02');
		expect(find('#open-announced-on')?.getAttribute('max')).toBe('2030-03-02');
	});

	it('shows nothing of an entry that is gone', async () => {
		await open();
		await click(`#record-report-${DONE.id}`);
		sent(dateUrl(DONE.id, 'report')).flush({ error: 'not_found' }, NOT_FOUND);
		await turn();
		http.expectOne({ method: 'GET', url: URL }).flush({ error: 'not_found' }, NOT_FOUND);
		await turn();

		expect(find('app-not-found-page')).not.toBeNull();
	});
});
