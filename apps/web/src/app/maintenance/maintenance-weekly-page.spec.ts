/* oxlint-disable vitest/max-expects -- each test walks through one flow */
/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_PATHS, type MaintenanceDetail, type WeekMark, weeksOfYear } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { AttachmentUploads } from '#/files/attachment-uploads';
import { exampleFile } from '#/files/testing/fake-attachments-api';
import { MaintenanceApi } from '#/maintenance/maintenance-api';
import { MaintenanceEntryPage } from '#/maintenance/maintenance-entry-page';
import { doneDate, exampleWeekly } from '#/maintenance/testing/example-maintenance';
import { LostSaves } from '#/tasks/lost-saves';
import { settled } from '#/tasks/testing/settled';

/** A Tuesday in week 16: the weeks 13 to 16 are not entered yet, week 9 is missing. */
const NOW = new Date('2027-04-20T10:00:00Z');
const WEEKS = weeksOfYear(2027);
const week = (number: number): string => WEEKS[number - 1] ?? '';
const DETAIL = { ...exampleWeekly(2027), revision: 4 };
const LOG = DETAIL.weekly ?? { marks: [], periods: [] };
/** Week 9 is entered too. */
const DETAIL_WITHOUT_MISSING = {
	...DETAIL,
	weekly: {
		...LOG,
		marks: [
			...LOG.marks,
			{
				confirmationId: null,
				note: null,
				reason: 'Urlaub',
				result: null,
				state: 'dropped' as const,
				week: week(9),
			},
		],
	},
};
const [FIRST, SECOND] = DETAIL.confirmations.map(({ id }) => id);
const ADDED = '44444444-0000-4000-8000-000000000009';
const URL = `${API_PATHS.maintenance}/${DETAIL.id}`;
const CONFLICT = { status: 409, statusText: 'Conflict' };
const SERVER_ERROR = { status: 500, statusText: 'Internal Server Error' };

const confirmed = (number: number, changes: Partial<WeekMark> = {}): WeekMark => ({
	confirmationId: ADDED,
	note: null,
	reason: null,
	result: 'no_findings',
	state: 'confirmed',
	week: week(number),
	...changes,
});

/**
 * @param marks - The marks of a new confirmation.
 * @param changes - What else differs.
 * @returns The entry after it.
 */
function withMarks(
	marks: readonly WeekMark[],
	changes: Partial<MaintenanceDetail> = {},
): MaintenanceDetail {
	const createdBy = DETAIL.confirmations.at(0)?.createdBy;
	assert(createdBy !== undefined);
	return {
		...DETAIL,
		confirmations: [
			...DETAIL.confirmations,
			{ createdAt: NOW.toISOString(), createdBy, files: [], id: ADDED },
		],
		revision: 5,
		weekly: { ...LOG, marks: [...LOG.marks, ...marks] },
		...changes,
	};
}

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

describe('the page of a weekly entry', () => {
	let http: HttpTestingController;
	let host: HTMLElement;
	let session: FakeSession;

	beforeEach(() => {
		session = new FakeSession(BOARD_ME);
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(NOW);
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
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

	/** @param detail - What the reads of the entry that wait are answered with. */
	async function answer(detail: MaintenanceDetail): Promise<void> {
		await turn();
		for (const request of http.match({ method: 'GET', url: URL })) {
			if (!request.cancelled) request.flush(detail);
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
		assert(field instanceof HTMLTextAreaElement, `no field ${selector}`);
		field.value = value;
		field.dispatchEvent(new Event('input'));
		await turn();
	}

	async function choose(...numbers: readonly number[]): Promise<void> {
		// oxlint-disable-next-line no-await-in-loop -- one week after the other
		for (const number of numbers) await click(`#week-${week(number)}`);
	}

	async function chooseFile(file: File): Promise<void> {
		const input = find('#entry-dialog input[type="file"]');
		assert(input instanceof HTMLInputElement);
		Object.defineProperty(input, 'files', { configurable: true, value: [file] });
		input.dispatchEvent(new Event('change'));
		await turn();
	}

	const ticked = (): number => host.querySelectorAll('app-week-strip input:checked').length;
	const cell = (number: number): HTMLInputElement => {
		const input = find(`#week-${week(number)}`);
		assert(input instanceof HTMLInputElement);
		return input;
	};
	const shownYear = (): HTMLSelectElement => {
		const year = find('#weeks-year');
		assert(year instanceof HTMLSelectElement);
		return year;
	};
	async function showYear(value: string): Promise<void> {
		const year = shownYear();
		year.value = value;
		year.dispatchEvent(new Event('change'));
		await turn();
	}

	const dialog = (): Element | null => find('#entry-dialog');
	const status = (): string => textOf(find('#entry-status'));
	const sent = (action: string): ReturnType<HttpTestingController['expectOne']> =>
		http.expectOne({ method: 'POST', url: `${URL}/weeks/${action}` });

	it('shows the weeks of the year and nothing of single dates', async () => {
		await open();

		expect([...host.querySelectorAll('h2')].map((heading) => textOf(heading))).toStrictEqual([
			'Angaben',
			'Wochen',
			'Verlauf',
		]);
		expect(textOf(find('#weeks-summary'))).toBe('10 von 11 Wochen, es fehlt KW 9');
		expect(host.querySelectorAll('app-week-strip input')).toHaveLength(52);
		expect(
			[3, 4, 8, 9, 16, 17].map((number) => [
				textOf(cell(number).closest('label')),
				cell(number).disabled,
			]),
		).toStrictEqual([
			['KW 3 mit Mangel', false],
			['KW 4 entfallen', false],
			['KW 8 bestätigt', false],
			['KW 9 fehlt', false],
			['KW 16 noch offen', false],
			['KW 17 kommt noch', true],
		]);
		expect(find('app-open-date')).toBeNull();
		expect(find('app-maintenance-log')).toBeNull();
		expect(find('#entry-delete')).toBeNull();
		expect(textOf(find('app-entry-head'))).not.toMatch(/Bericht|Ausfall/u);
		expect(textOf(find('app-maintenance-history'))).toContain('(KW 1–3, 5–8/2027)');
	});

	it('lists the confirmations, newest first, with defects, and why a week was dropped', async () => {
		await open();

		expect(
			[...host.querySelectorAll('app-weekly-section article h4')].map((heading) => [
				heading.id,
				textOf(heading),
			]),
		).toStrictEqual([
			[`confirmation-${SECOND}`, 'KW 10–12'],
			[`confirmation-${FIRST}`, 'KW 1–3, 5–8'],
		]);
		expect(textOf(find(`article[aria-labelledby="confirmation-${FIRST}"]`))).toContain(
			'KW 3: Mangel festgestellt. Das Licht im Aufzug flackert.',
		);
		expect(textOf(find('#weeks-dropped'))).toContain('KW 4: Die Anlage war außer Betrieb.');
	});

	it('keeps the old log of an entry from before, without its actions', async () => {
		await open({ ...DETAIL, dates: [doneDate(7, '2026-12-01')] });

		expect(host.querySelectorAll('app-log-record')).toHaveLength(1);
		expect(find('#log-past')).toBeNull();
		expect(find('[id^="record-correct-"]')).toBeNull();
		expect(find('[id^="record-reopen-"]')).toBeNull();
		expect(find('#entry-delete')).toBeNull();
	});

	it('can be deleted while no week is entered', async () => {
		await open({ ...DETAIL, confirmations: [], weekly: { ...LOG, marks: [] } });

		expect(find('#entry-delete')).not.toBeNull();
	});

	it('confirms the chosen weeks, one with a defect that needs a note', async () => {
		await open();
		await choose(13, 14);
		await click('#weeks-confirm');

		expect(textOf(dialog())).toContain('KW 13, 29.03.2027 bis 04.04.2027');

		await click(`#week-defect-${week(14)}`);
		await click('#entry-dialog-submit');

		expect(textOf(dialog())).toContain('Bitte den Mangel beschreiben');
		expect(document.activeElement?.id).toBe(`week-note-${week(14)}`);

		await type(`#week-note-${week(14)}`, ' Licht defekt ');
		await click('#entry-dialog-submit');
		await click('#entry-dialog-submit');
		const request = sent('confirm');

		expect(request.request.body).toStrictEqual({
			revision: 4,
			weeks: [
				{ note: null, result: 'no_findings', week: week(13) },
				{ note: 'Licht defekt', result: 'defect', week: week(14) },
			],
		});

		request.flush(withMarks([confirmed(13), confirmed(14)], { confirmationId: ADDED }));
		await turn();

		expect(dialog()).toBeNull();
		expect(status()).toBe('Die Bestätigung ist gespeichert.');
		expect(document.activeElement?.id).toBe(`confirmation-${ADDED}`);
		expect(ticked()).toBe(0);
	});

	it('keeps the note through a conflict and leaves out what someone else confirmed', async () => {
		await open();
		await choose(13, 14);
		await click('#weeks-confirm');
		await click(`#week-defect-${week(14)}`);
		await type(`#week-note-${week(14)}`, 'Licht defekt');
		await click('#entry-dialog-submit');
		sent('confirm').flush({ error: 'maintenance_changed' }, CONFLICT);
		await answer(withMarks([confirmed(13)], { revision: 6 }));

		expect(textOf(dialog())).toContain('Deine Eingaben stehen noch hier');
		expect(textOf(dialog())).toContain('inzwischen eingetragen');
		expect(find(`#week-note-${week(14)}`)).toHaveProperty('value', 'Licht defekt');

		await click('#entry-dialog-submit');

		expect(sent('confirm').request.body).toStrictEqual({
			revision: 6,
			weeks: [{ note: 'Licht defekt', result: 'defect', week: week(14) }],
		});
	});

	it('says that nothing is left to save, still shows the note, and sends nothing', async () => {
		await open();
		await choose(13);
		await click('#weeks-confirm');
		await click(`#week-defect-${week(13)}`);
		await type(`#week-note-${week(13)}`, 'Licht defekt');
		await click('#entry-dialog-submit');
		sent('confirm').flush({ error: 'maintenance_date_closed' }, CONFLICT);
		await answer(withMarks([confirmed(13)], { revision: 6 }));

		expect(textOf(dialog())).toContain('lassen sich aber nicht mehr speichern');
		expect(textOf(dialog())).toContain('Licht defekt');

		await click('#entry-dialog-submit');

		http.expectNone(({ method }) => method === 'POST');
	});

	it('drops weeks with a reason', async () => {
		await open();
		await choose(9);
		await click('#weeks-drop');
		await click('#entry-dialog-submit');

		expect(textOf(dialog())).toContain('Bitte einen Grund eingeben');

		await type('#drop-weeks-reason', 'Urlaub');
		await click('#entry-dialog-submit');
		const request = sent('drop');

		expect(request.request.body).toStrictEqual({
			reason: 'Urlaub',
			revision: 4,
			weeks: [week(9)],
		});

		const mark = confirmed(9, {
			confirmationId: null,
			reason: 'Urlaub',
			result: null,
			state: 'dropped',
		});
		request.flush({ ...DETAIL, revision: 5, weekly: { ...LOG, marks: [...LOG.marks, mark] } });
		await turn();

		expect(textOf(find('#weeks-summary'))).toBe('10 von 10 Wochen');
		expect(status()).toBe('Als entfallen eingetragen.');
		expect(document.activeElement?.id).toBe('weeks-title');
	});

	it('takes weeks back after saying that note and photo go', async () => {
		await open();
		const uploads = TestBed.inject(AttachmentUploads);
		const discard = vi.spyOn(uploads, 'discard');
		const giveUp = vi.spyOn(uploads, 'giveUp');
		await choose(10, 11, 12);
		await click('#weeks-reset');

		expect(textOf(find('dialog'))).toContain('KW 10–12');
		expect(textOf(find('dialog'))).toMatch(/Notizen.*gelöscht.*Foto/u);
		expect(textOf(find('dialog'))).toContain('soweit sie noch zählen, wieder offen');

		await click('#confirm-action');
		const request = sent('reset');

		expect(request.request.body).toStrictEqual({
			revision: 4,
			weeks: [week(10), week(11), week(12)],
		});

		request.flush({
			...DETAIL,
			confirmations: DETAIL.confirmations.slice(0, 1),
			revision: 5,
			weekly: {
				...LOG,
				marks: LOG.marks.filter(({ confirmationId }) => confirmationId !== SECOND),
			},
		});
		await turn();

		expect(discard).toHaveBeenCalledExactlyOnceWith({ id: SECOND, kind: 'confirmation' });
		expect(giveUp).not.toHaveBeenCalled();
		expect(status()).toBe('Die Eintragung ist zurückgenommen.');
		expect(ticked()).toBe(0);
	});

	it('acts only on the weeks an action is for, and says when there is none', async () => {
		await open();
		await click('#weeks-confirm');

		expect(dialog()).toBeNull();
		expect(textOf(find('#weeks-chosen'))).toContain('noch nicht eingetragen');

		await choose(8);
		await click('#weeks-drop');

		expect(dialog()).toBeNull();

		await choose(13);

		expect(textOf(find('#weeks-chosen'))).toBe('2 Wochen ausgewählt');

		await click('#weeks-drop');

		expect(textOf(dialog())).toContain('KW 13');
		expect(textOf(dialog())).not.toContain('KW 8');
	});

	describe('across the turn of a year', () => {
		/** Week 53/2026 has its Sunday in January, so its month is the one of week 1/2027. */
		const LAST_OF_2026 = '2026-12-28';
		const SINCE_2026 = {
			...DETAIL,
			weekly: { ...LOG, periods: [{ from: '2026-12-21', to: null }] },
		};
		const NEW_ENTRY = {
			...DETAIL,
			confirmations: [],
			weekly: { marks: [], periods: [{ from: LAST_OF_2026, to: null }] },
		};

		it('opens the year of the oldest missing week, and stays there', async () => {
			await open(SINCE_2026);

			expect([...shownYear().options].map(({ value }) => value)).toStrictEqual(['2027', '2026']);
			expect(shownYear().value).toBe('2026');
			expect(host.querySelectorAll('app-week-strip input')).toHaveLength(53);
			expect(textOf(find('#weeks-summary'))).toBe('0 von 2 Wochen, es fehlen KW 52–53');
			expect(find('app-weekly-section article')).toBeNull();

			TestBed.inject(MaintenanceApi).reload();
			const { marks } = DETAIL_WITHOUT_MISSING.weekly;
			const entered = ['2026-12-21', LAST_OF_2026].map((start) => confirmed(1, { week: start }));
			await answer({
				...SINCE_2026,
				revision: 5,
				weekly: { ...SINCE_2026.weekly, marks: [...marks, ...entered] },
			});

			expect(textOf(find('#weeks-summary'))).toBe('2 von 2 Wochen');
			expect(shownYear().value).toBe('2026');
		});

		it('opens the running year when no week is missing', async () => {
			await open(DETAIL_WITHOUT_MISSING);

			expect(shownYear().value).toBe('2027');
		});

		it('keeps the choice, names the weeks of both years and lets it be cleared', async () => {
			await open(SINCE_2026);
			await click(`#week-${LAST_OF_2026}`);

			expect(textOf(find('#weeks-chosen'))).toBe('1 Woche ausgewählt');
			expect(find('#weeks-clear')).toBeNull();

			await showYear('2027');

			expect(ticked()).toBe(0);
			expect(textOf(find('#weeks-chosen'))).toBe('1 Woche ausgewählt: KW 53/2026');

			await choose(13);

			expect(textOf(find('#weeks-chosen'))).toBe('2 Wochen ausgewählt: KW 53/2026, KW 13/2027');

			await click('#weeks-clear');

			expect(ticked()).toBe(0);
			expect(textOf(find('#weeks-chosen'))).toBe('');
			expect(find('#weeks-clear')).toBeNull();
			expect(document.activeElement?.id).toBe('weeks-title');

			await showYear('2026');

			expect(ticked()).toBe(0);
		});

		it('confirms week 53/2026 together with week 1/2027 and one photo', async () => {
			await open(NEW_ENTRY);
			await click(`#week-${LAST_OF_2026}`);
			await showYear('2027');
			await choose(1);
			await click('#weeks-confirm');

			expect(textOf(dialog())).toContain('KW 53, 28.12.2026 bis 03.01.2027');
			expect(textOf(dialog())).toContain('KW 1, 04.01.2027 bis 10.01.2027');

			await chooseFile(exampleFile('Liste.jpg'));
			await click('#entry-dialog-submit');
			const request = sent('confirm');

			expect(request.request.body).toMatchObject({
				weeks: [{ week: LAST_OF_2026 }, { week: week(1) }],
			});

			const after = {
				...withMarks([]),
				confirmationId: ADDED,
				weekly: {
					...NEW_ENTRY.weekly,
					marks: [confirmed(1, { week: LAST_OF_2026 }), confirmed(1)],
				},
			};
			request.flush(after);
			await turn();

			expect(document.activeElement?.id).toBe(`confirmation-${ADDED}`);
			expect(textOf(document.activeElement)).toBe('KW 53/2026, KW 1/2027');

			http.expectOne({
				method: 'POST',
				url: `${API_PATHS.maintenance}/confirmations/${ADDED}/files`,
			});
		});

		it('shows the year of the chosen weeks when none is in the shown one', async () => {
			await open(SINCE_2026);
			await click(`#week-${LAST_OF_2026}`);
			await showYear('2027');
			await click('#weeks-drop');

			expect(textOf(dialog())).toContain('KW 53');
			expect(shownYear().value).toBe('2026');
		});

		it('takes no more weeks at once than the API', async () => {
			const first = '2024-01-01';
			await open({
				...NEW_ENTRY,
				weekly: { marks: [], periods: [{ from: first, to: null }] },
			});
			for (const year of ['2024', '2025', '2026']) {
				// oxlint-disable-next-line no-await-in-loop -- one year after the other
				await showYear(year);
				for (const input of host.querySelectorAll<HTMLInputElement>('app-week-strip input')) {
					input.click();
				}
				// oxlint-disable-next-line no-await-in-loop -- as above
				await turn();
			}
			await click('#weeks-confirm');

			expect(dialog()).toBeNull();
			expect(textOf(find('#weeks-chosen'))).toBe('Wähle höchstens 106 Wochen auf einmal.');
		});
	});

	it('uploads the photo to the confirmation and lets a failed one be sent again', async () => {
		await open();
		await choose(13);
		await click('#weeks-confirm');
		await chooseFile(exampleFile('Liste.jpg'));

		expect(textOf(dialog())).toContain('Liste.jpg');

		await click('#entry-dialog-submit');
		http.expectNone(({ url }) => url.includes('/files'));
		const after = withMarks([confirmed(13)], { confirmationId: ADDED });
		sent('confirm').flush(after);
		await answer(after);
		http
			.expectOne({ method: 'POST', url: `${API_PATHS.maintenance}/confirmations/${ADDED}/files` })
			.flush({ error: 'internal' }, SERVER_ERROR);
		await answer(after);

		const article = `article[aria-labelledby="confirmation-${ADDED}"]`;

		expect(textOf(find(article))).toContain('Liste.jpg');
		expect(find(`${article} [data-retry]`)).not.toBeNull();
		expect(find(`${article} #file-add-${ADDED}`)).not.toBeNull();
	});

	it('uploads the photo also when the page was left, and keeps a failure for later', async () => {
		await open();
		await choose(13);
		await click('#weeks-confirm');
		await chooseFile(exampleFile('Liste.jpg'));
		await click('#entry-dialog-submit');
		const request = sent('confirm');
		await TestBed.inject(Router).navigateByUrl('/wartung');
		await turn();
		request.flush(withMarks([confirmed(13)], { confirmationId: ADDED }));
		await turn();
		http
			.expectOne({ method: 'POST', url: `${API_PATHS.maintenance}/confirmations/${ADDED}/files` })
			.flush({ error: 'internal' }, SERVER_ERROR);
		await turn();

		expect(TestBed.inject(LostSaves).own()).toMatchObject([
			{ name: 'Kontrolle Aufzug 1', text: 'Liste.jpg' },
		]);
	});

	it('keeps the notes of a refused confirmation for later when the page was left', async () => {
		await open();
		await choose(13);
		await click('#weeks-confirm');
		await click(`#week-defect-${week(13)}`);
		await type(`#week-note-${week(13)}`, 'Licht defekt');
		await chooseFile(exampleFile('Liste.jpg'));
		await click('#entry-dialog-submit');
		const request = sent('confirm');
		await TestBed.inject(Router).navigateByUrl('/wartung');
		await turn();
		request.flush({ error: 'maintenance_changed' }, CONFLICT);
		await turn();

		expect(TestBed.inject(LostSaves).own()).toMatchObject([
			{ field: 'Wochen bestätigen', text: 'KW 13/2027 · KW 13/2027: Licht defekt · Liste.jpg' },
		]);
	});

	it('names the weeks of a refused drop when the page was left', async () => {
		await open();
		await choose(9, 13);
		await click('#weeks-drop');
		await type('#drop-weeks-reason', 'Urlaub');
		await click('#entry-dialog-submit');
		const drop = sent('drop');
		await TestBed.inject(Router).navigateByUrl('/wartung');
		await turn();
		drop.flush({ error: 'maintenance_changed' }, CONFLICT);
		await turn();

		expect(TestBed.inject(LostSaves).own()).toMatchObject([
			{ field: 'Wochen als entfallen eintragen', text: 'KW 9, 13/2027: Urlaub' },
		]);
	});

	it('names the weeks of a refused taking back when the page was left', async () => {
		await open();
		await choose(10, 11);
		await click('#weeks-reset');
		await click('#confirm-action');
		const reset = sent('reset');
		await TestBed.inject(Router).navigateByUrl('/wartung');
		await turn();
		reset.flush({ error: 'maintenance_changed' }, CONFLICT);
		await turn();

		expect(TestBed.inject(LostSaves).own()).toMatchObject([{ text: 'KW 10–11/2027' }]);
	});

	it.each([null, ADMIN_ME])(
		'keeps each chosen photo for its owner when the account changes meanwhile',
		async (next) => {
			await open();
			await choose(13);
			await click('#weeks-confirm');
			await chooseFile(exampleFile('Liste.jpg'));
			await chooseFile(exampleFile('Rückseite.jpg'));
			await click('#entry-dialog-submit');
			const request = sent('confirm');
			session.set(next);
			await turn();
			request.flush(withMarks([confirmed(13)], { confirmationId: ADDED }));
			await turn();
			http.expectNone(({ url }) => url.includes('/files'));
			const lost = TestBed.inject(LostSaves);

			expect(lost.own()).toStrictEqual([]);

			session.set(BOARD_ME);

			expect(lost.own()).toMatchObject([
				{ code: 'unauthenticated', name: 'Kontrolle Aufzug 1', text: 'Liste.jpg' },
				{ code: 'unauthenticated', name: 'Kontrolle Aufzug 1', text: 'Rückseite.jpg' },
			]);
		},
	);

	it('refuses a file of another type before anything is confirmed', async () => {
		await open();
		await choose(13);
		await click('#weeks-confirm');
		await chooseFile(exampleFile('Liste.exe'));

		expect(textOf(dialog())).toContain('„Liste.exe“: Dieser Dateityp ist nicht erlaubt.');
	});

	it('hands on the uploads when a confirmation is gone after a reload', async () => {
		await open();
		const giveUp = vi.spyOn(TestBed.inject(AttachmentUploads), 'giveUp');
		TestBed.inject(MaintenanceApi).reload();
		await answer({
			...DETAIL,
			confirmations: DETAIL.confirmations.slice(0, 1),
			revision: 6,
			weekly: {
				...LOG,
				marks: LOG.marks.filter(({ confirmationId }) => confirmationId !== SECOND),
			},
		});

		expect(giveUp).toHaveBeenCalledExactlyOnceWith({ id: SECOND, kind: 'confirmation' });
		expect(textOf(host)).toContain('Eine Bestätigung wurde inzwischen zurückgenommen');
	});

	it('ends and resumes with words for weeks', async () => {
		await open();
		await click('#entry-end');

		expect(textOf(find('dialog'))).toContain('laufende Woche');

		await click('#confirm-action');
		const ended = {
			...DETAIL,
			endedAt: NOW.toISOString(),
			revision: 5,
			weekly: { ...LOG, periods: [{ from: week(1), to: week(15) }] },
		};
		http.expectOne({ method: 'POST', url: `${URL}/end` }).flush(ended);
		await turn();

		expect(cell(16).disabled).toBe(true);
		expect(textOf(cell(16).closest('label'))).toContain('zählt nicht');

		await click('#entry-end');

		expect(textOf(find('label[for="date-day"]'))).toBe('Erste Woche');
	});
});
