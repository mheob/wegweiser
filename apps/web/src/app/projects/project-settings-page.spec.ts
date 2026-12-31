/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest,
} from '@angular/common/http/testing';
import { ApplicationRef, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
	type AccessLevel,
	API_PATHS,
	type ProjectDetail,
	type RightsResponse,
} from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { EXAMPLE_FIELDS, FIELDS } from '#/fields/testing/example-fields';
import { ProjectSettingsPage } from '#/projects/project-settings-page';
import { ProjectsApi } from '#/projects/projects-api';
import { EXAMPLE_PROJECT, SECTIONS } from '#/projects/testing/example-project';
import { settled } from '#/tasks/testing/settled';

const ID = EXAMPLE_PROJECT.id;
const URL = `${API_PATHS.projects}/${ID}`;
const RIGHTS_URL = `${URL}/rights`;
const CANDIDATES_URL = `${URL}/rights/candidates`;
const FIELDS_URL = `${URL}/fields`;
const HISTORY_URL = `${URL}/history`;
const NO_CONTENT = { status: 204, statusText: 'No Content' };

const ERIKA = { active: true, id: BOARD_ME.id, name: 'Erika Beispiel' };
const PAULA = { active: true, id: 'cccccccc-0000-4000-8000-000000000001', name: 'Paula Probe' };
const OTTO = { active: true, id: 'cccccccc-0000-4000-8000-000000000002', name: 'Otto Muster' };

const RIGHTS: RightsResponse = {
	people: [{ level: 'read', person: PAULA }],
	roles: { admin: 'manage', board: 'delete', property_management: 'write' },
};

const project = (level: AccessLevel, changes: Partial<ProjectDetail> = {}): ProjectDetail => ({
	...EXAMPLE_PROJECT,
	level,
	...changes,
});

@Component({ selector: 'app-stub', template: '' })
class Stub {}

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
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

describe(ProjectSettingsPage, () => {
	let http: HttpTestingController;
	let session: FakeSession;
	let host: HTMLElement;

	beforeEach(() => {
		session = new FakeSession(ADMIN_ME);
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([
					{ component: ProjectSettingsPage, path: 'projekte/:id/einstellungen' },
					{ component: Stub, path: 'projekte/:id' },
				]),
				{ provide: SessionStore, useValue: session },
			],
		});
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	function flush(url: string, body: object): void {
		// Reads only: a change stays for the spec to look at.
		const reads = http.match((request) => request.method === 'GET' && request.url === url);
		for (const request of reads) if (!request.cancelled) request.flush(body);
	}

	/**
	 * Answers every read that waits.
	 *
	 * @param detail - The project.
	 * @param rights - Its rights.
	 * @param people - Who may get an exception.
	 */
	async function answer(
		detail: ProjectDetail = project('manage'),
		rights: RightsResponse = RIGHTS,
		people = [ERIKA, OTTO, PAULA],
	): Promise<void> {
		for (let round = 0; round < 3; round += 1) {
			// oxlint-disable-next-line eslint/no-await-in-loop -- one round after the other
			await turn();
			flush(URL, detail);
			flush(RIGHTS_URL, rights);
			flush(CANDIDATES_URL, { people });
			flush(FIELDS_URL, { fields: EXAMPLE_FIELDS });
			flush(HISTORY_URL, {
				entries: [{ actor: ERIKA, at: '2027-01-04T10:00:00.000Z', id: '1', taskName: 'Laub' }],
			});
			flush(API_PATHS.projects, { projects: [] });
		}
		await TestBed.inject(ApplicationRef).whenStable();
		await turn();
	}

	async function open(detail?: ProjectDetail, rights?: RightsResponse): Promise<void> {
		const harness = await RouterTestingHarness.create();
		await harness.navigateByUrl(`/projekte/${ID}/einstellungen`, ProjectSettingsPage);
		const page = harness.routeNativeElement;
		assert(page);
		host = page;
		const root: unknown = harness.fixture.nativeElement;
		assert(root instanceof Node);
		document.body.append(root);
		await answer(detail, rights);
	}

	function element(selector: string): HTMLElement {
		const found = host.querySelector<HTMLElement>(selector);
		assert(found, selector);
		return found;
	}

	function field(selector: string): HTMLInputElement {
		const found = element(selector);
		assert(found instanceof HTMLInputElement);
		return found;
	}

	function menu(selector: string): HTMLSelectElement {
		const found = element(selector);
		assert(found instanceof HTMLSelectElement);
		return found;
	}

	async function click(selector: string): Promise<void> {
		element(selector).click();
		await turn();
	}

	async function type(selector: string, value: string): Promise<void> {
		const input = field(selector);
		input.value = value;
		input.dispatchEvent(new Event('input'));
		await turn();
	}

	async function choose(selector: string, value: string): Promise<void> {
		const select = menu(selector);
		select.value = value;
		select.dispatchEvent(new Event('change'));
		await turn();
	}

	async function submit(selector: string): Promise<void> {
		element(selector).closest('form')?.requestSubmit();
		await turn();
	}

	/** @returns The loads of the rights that wait; they leave the queue. */
	function takeLoads(): TestRequest[] {
		return http.match((request) => request.method === 'GET' && request.url === RIGHTS_URL);
	}

	/** @param rights - The answer to the load before a save. */
	async function reread(rights: RightsResponse = RIGHTS): Promise<void> {
		http
			.expectOne((request) => request.method === 'GET' && request.url === RIGHTS_URL)
			.flush(rights);
		await turn();
	}

	/**
	 * Saves the rights: the page loads them afresh before it sends.
	 *
	 * @param rights - What that load answers.
	 */
	async function save(rights: RightsResponse = RIGHTS): Promise<void> {
		await submit('#exception-pick');
		await reread(rights);
	}

	async function refuse(url: string, code: string, status: number): Promise<void> {
		http.expectOne(url).flush({ error: code }, { status, statusText: 'No' });
		await turn();
	}

	async function agree(url: string): Promise<void> {
		http.expectOne(url).flush(null, NO_CONTENT);
		await turn();
	}

	it('lets delete manage the sections and read the history, nothing more', async () => {
		session.set(BOARD_ME);
		await open(project('delete'));

		expect(host.querySelectorAll('input[id^="section-name-"]')).toHaveLength(3);
		expect(host.querySelector('#project-name')).toBeNull();
		expect(host.querySelector('#rights-board')).toBeNull();
		expect(host.querySelector('#project-archive')).toBeNull();
		expect(host.textContent).toContain('Laub');

		http.expectNone(RIGHTS_URL);
		http.expectNone(CANDIDATES_URL);
	});

	it('shows the fields with manage, and asks for none without it', async () => {
		await open();

		expect(host.querySelector(`#field-name-${FIELDS.cost}`)).not.toBeNull();

		TestBed.inject(ProjectsApi).reload();
		await turn();
		flush(URL, project('delete'));
		await turn();
		http.match(FIELDS_URL);
		TestBed.inject(ProjectsApi).reload();
		await turn();
		http.expectNone(FIELDS_URL);

		expect(host.querySelector('app-field-settings')).toBeNull();
	});

	it('leads back to the project below delete', async () => {
		session.set(BOARD_ME);
		await open(project('write'));

		expect(TestBed.inject(Router).url).toBe(`/projekte/${ID}`);
	});

	it('shows not found without access', async () => {
		const harness = await RouterTestingHarness.create();
		await harness.navigateByUrl(`/projekte/${ID}/einstellungen`, ProjectSettingsPage);
		TestBed.tick();
		http.expectOne(URL).flush({ error: 'not_found' }, { status: 404, statusText: 'No' });
		await turn();

		expect(harness.routeNativeElement?.querySelector('app-not-found-page')).not.toBeNull();
	});

	it('adds, renames and moves sections', async () => {
		await open();

		await type('#section-new', 'Geplant');
		await submit('#section-new');
		const created = http.expectOne(`${URL}/sections`);

		expect(created.request.body).toStrictEqual({ name: 'Geplant' });

		created.flush({ id: SECTIONS.done }, { status: 201, statusText: 'Created' });
		await turn();

		expect(field('#section-new').value).toBe('');

		await answer();
		await type(`#section-name-${SECTIONS.todo}`, 'Offen');
		await submit(`#section-name-${SECTIONS.todo}`);
		const renamed = http.expectOne(`${API_PATHS.sections}/${SECTIONS.todo}`);

		expect(renamed.request.body).toStrictEqual({ name: 'Offen' });

		renamed.flush(null, NO_CONTENT);
		await turn();

		// The old load does not take the new name back.
		expect(field(`#section-name-${SECTIONS.todo}`).value).toBe('Offen');

		await answer();
		await click(`#section-down-${SECTIONS.todo}`);
		const moved = http.expectOne(`${API_PATHS.sections}/${SECTIONS.todo}`);

		expect(moved.request.body).toStrictEqual({ index: 1 });

		// No second move from the old order.
		await click(`#section-down-${SECTIONS.progress}`);
		http.expectNone(`${API_PATHS.sections}/${SECTIONS.progress}`);
	});

	it('keeps a refused section name, without taking the focus', async () => {
		await open();
		await type(`#section-name-${SECTIONS.todo}`, 'Offen');
		await submit(`#section-name-${SECTIONS.todo}`);
		element('#section-new').focus();
		await refuse(`${API_PATHS.sections}/${SECTIONS.todo}`, 'request_failed', 500);
		await answer();

		expect(field(`#section-name-${SECTIONS.todo}`).value).toBe('Offen');
		expect(document.activeElement).toBe(element('#section-new'));
		expect(host.querySelector('[role="alert"]')).not.toBeNull();
	});

	it('deletes a section with tasks after asking where they go', async () => {
		await open();
		await click(`#section-delete-${SECTIONS.todo}`);
		await submit('#delete-section-target');
		http.expectNone(`${API_PATHS.sections}/${SECTIONS.todo}/delete`);

		await choose('#delete-section-target', SECTIONS.done);
		await submit('#delete-section-target');
		const url = `${API_PATHS.sections}/${SECTIONS.todo}/delete`;
		const request = http.expectOne(url);

		expect(request.request.body).toStrictEqual({ moveTo: SECTIONS.done });

		request.flush({ error: 'request_failed' }, { status: 500, statusText: 'No' });
		await answer();

		expect(menu('#delete-section-target').value).toBe(SECTIONS.done);

		await submit('#delete-section-target');
		await agree(url);

		expect(host.querySelector('dialog')).toBeNull();
		expect(document.activeElement).toBe(element(`#section-name-${SECTIONS.progress}`));

		// No move from the order that still shows the deleted section.
		await click(`#section-down-${SECTIONS.progress}`);
		http.expectNone(`${API_PATHS.sections}/${SECTIONS.progress}`);
	});

	it('deletes a section without tasks without a target', async () => {
		await open();
		await click(`#section-delete-${SECTIONS.done}`);

		expect(host.querySelector('#delete-section-target')).toBeNull();

		await submit('#delete-section-confirm');

		expect(
			http.expectOne(`${API_PATHS.sections}/${SECTIONS.done}/delete`).request.body,
		).toStrictEqual({ moveTo: null });
	});

	it('renames the project', async () => {
		await open();
		await type('#project-name', 'Garten');
		await submit('#project-name');
		const request = http.expectOne(URL);

		expect(request.request.method).toBe('PATCH');
		expect(request.request.body).toStrictEqual({ name: 'Garten' });
	});

	it('shows Admin fixed and sends every role with the exceptions', async () => {
		await open();

		expect(host.querySelector('#rights-admin')).toBeNull();

		await choose('#rights-house_staff', 'read');
		await choose('#exception-pick', OTTO.id);
		await choose('#exception-pick-level', 'write');
		await click('#exception-add');
		await save();

		const request = http.expectOne(RIGHTS_URL);

		expect(request.request.method).toBe('PUT');
		expect(request.request.body).toStrictEqual({
			people: [
				{ id: PAULA.id, level: 'read' },
				{ id: OTTO.id, level: 'write' },
			],
			roles: {
				admin: 'manage',
				board: 'delete',
				house_staff: 'read',
				owner: null,
				property_management: 'write',
				resident: null,
			},
		});
	});

	it('asks before taking access away', async () => {
		await open();
		await click(`#exception-remove-${PAULA.id}`);
		await save();
		http.expectNone(RIGHTS_URL);

		expect(element('dialog').textContent).toContain('Paula Probe');

		await click('#confirm-action');
		await reread();

		expect(http.expectOne(RIGHTS_URL).request.body).toMatchObject({ people: [] });
	});

	it('takes the access of a role away, after asking', async () => {
		await open();
		await choose('#rights-board', '');

		expect(menu('#rights-board').value).toBe('');

		await save();
		await click('#confirm-action');
		await reread();

		expect(http.expectOne(RIGHTS_URL).request.body).toMatchObject({ roles: { board: null } });
	});

	it('keeps what another manager changed meanwhile', async () => {
		await open();
		await choose('#rights-house_staff', 'read');
		await save({
			people: [...RIGHTS.people, { level: 'write', person: OTTO }],
			roles: { ...RIGHTS.roles, board: 'read', owner: 'read' },
		});

		expect(http.expectOne(RIGHTS_URL).request.body).toMatchObject({
			people: [
				{ id: PAULA.id, level: 'read' },
				{ id: OTTO.id, level: 'write' },
			],
			roles: { board: 'read', house_staff: 'read', owner: 'read' },
		});
	});

	it('does not put back what was changed and changed back', async () => {
		await open();
		await choose('#rights-board', 'write');
		await choose('#rights-board', 'delete');
		await choose('#rights-house_staff', 'read');
		await save({ ...RIGHTS, roles: { ...RIGHTS.roles, board: 'read' } });

		expect(http.expectOne(RIGHTS_URL).request.body).toMatchObject({ roles: { board: 'read' } });
	});

	it('believes the fresh load over an earlier save', async () => {
		await open();
		await choose('#rights-board', 'write');
		await save();
		await agree(RIGHTS_URL);
		await choose('#rights-house_staff', 'read');
		const changed: RightsResponse = { ...RIGHTS, roles: { ...RIGHTS.roles, board: 'read' } };
		// The load after the save is still on its way.
		takeLoads();
		await save(changed);

		expect(http.expectOne((request) => request.method === 'PUT').request.body).toMatchObject({
			roles: { board: 'read' },
		});
	});

	it.each([
		{ select: '#rights-board', sent: { roles: { board: 'delete' } }, value: 'delete' },
		{
			select: `#exception-${PAULA.id}`,
			sent: { people: [{ id: PAULA.id, level: 'read' }] },
			value: 'read',
		},
	])('sends a level chosen back before the reload after a save ($select)', async (row) => {
		await open();
		await choose(row.select, 'write');
		await save();
		await agree(RIGHTS_URL);
		takeLoads();

		await choose(row.select, row.value);

		expect(menu(row.select).value).toBe(row.value);

		// The server has what the first save wrote.
		await save({
			people: [{ level: 'write', person: PAULA }],
			roles: { ...RIGHTS.roles, board: 'write' },
		});
		const body: unknown = http.expectOne((request) => request.method === 'PUT').request.body;

		expect(body).toMatchObject(row.sent);
	});

	it('keeps a level chosen back while the rights still load for the save', async () => {
		await open();
		await choose('#rights-board', 'write');
		await submit('#exception-pick');
		await choose('#rights-board', 'delete');
		await reread({ ...RIGHTS, roles: { ...RIGHTS.roles, board: 'read' } });

		const body: unknown = http.expectOne((request) => request.method === 'PUT').request.body;

		expect(body).toMatchObject({ roles: { board: 'delete' } });
	});

	it('asks again when more would be taken away than was confirmed', async () => {
		await open();
		await click(`#exception-remove-${PAULA.id}`);
		await choose('#rights-board', '');
		await save({ ...RIGHTS, roles: { admin: 'manage' } });
		await click('#confirm-action');
		await reread();

		// The board has access again: that is one more to lose.
		http.expectNone(RIGHTS_URL);

		expect(element('dialog').textContent).toContain('Beirat');
	});

	it('sends nothing when the rights cannot be loaded, and keeps the choice', async () => {
		await open();
		await choose('#rights-board', 'write');
		await submit('#exception-pick');
		await refuse(RIGHTS_URL, 'request_failed', 500);

		http.expectNone((request) => request.method === 'PUT');

		expect(menu('#rights-board').value).toBe('write');
		expect(host.querySelector('[role="alert"]')).not.toBeNull();

		// Nothing to save any more: the old refusal goes.
		await answer();
		await choose('#rights-board', 'delete');
		await save();

		expect(host.querySelector('[role="alert"]')).toBeNull();
		expect(host.textContent).toContain('Es gibt nichts zu speichern.');
	});

	it('sends nothing for an account that is gone by the time the rights are there', async () => {
		await open();
		await choose('#rights-board', 'write');
		await submit('#exception-pick');
		const load = http.expectOne(RIGHTS_URL);
		session.set(BOARD_ME);
		await turn();
		load.flush(RIGHTS);
		await turn();

		expect(http.match((request) => request.method === 'PUT')).toHaveLength(0);
	});

	it('drops the archive status when the state changes elsewhere', async () => {
		await open();
		await click('#project-archive');
		await click('#confirm-action');
		await agree(`${URL}/archive`);
		await answer(project('manage', { archived: true }));

		expect(host.textContent).toContain('Das Projekt ist archiviert.');

		TestBed.inject(ProjectsApi).reload();
		await answer(project('manage'));

		expect(element('app-archive-settings [role="status"]').textContent.trim()).toBe('');
	});

	it('closes the dialog of a section that is gone and keeps the focus on the page', async () => {
		await open();
		await click(`#section-delete-${SECTIONS.todo}`);
		TestBed.inject(ProjectsApi).reload();
		await answer(project('manage', { sections: EXAMPLE_PROJECT.sections.slice(1) }));

		expect(host.querySelector('dialog')).toBeNull();
		expect(document.activeElement).toBe(element(`#section-name-${SECTIONS.progress}`));
	});

	it('marks a chosen person who can no longer be chosen', async () => {
		await open();
		await choose('#exception-pick', OTTO.id);
		await click('#exception-add');
		await save();
		await refuse(RIGHTS_URL, 'invalid_request', 400);
		await answer(undefined, undefined, [ERIKA, PAULA]);

		expect(element(`#exception-remove-${OTTO.id}`).closest('li')?.textContent).toContain(
			'Nicht mehr wählbar',
		);
	});

	it('keeps the chosen rights after a refusal and drops them on 404', async () => {
		await open();
		await choose('#rights-board', 'write');
		await save();
		await refuse(RIGHTS_URL, 'request_failed', 500);
		await answer();

		expect(menu('#rights-board').value).toBe('write');

		TestBed.inject(ProjectsApi).reload();
		TestBed.tick();
		for (const request of http.match(URL))
			request.flush({ error: 'not_found' }, { status: 404, statusText: 'No' });
		await turn();

		expect(host.querySelector('app-not-found-page')).not.toBeNull();
		expect(host.querySelector('#rights-board')).toBeNull();
	});

	it('shows nothing of a kept choice to another account', async () => {
		await open();
		await type('#project-name', 'Geheim');
		await choose('#rights-board', 'write');

		session.set(BOARD_ME);
		await turn();
		await answer();

		expect(field('#project-name').value).toBe(EXAMPLE_PROJECT.name);
		expect(menu('#rights-board').value).toBe('delete');
	});

	it('archives only after a confirmation, and restores at once', async () => {
		await open();
		await click('#project-archive');
		http.expectNone(`${URL}/archive`);
		await click('#confirm-action');
		await agree(`${URL}/archive`);
		await answer(project('manage', { archived: true }));

		expect(field('#project-name').readOnly).toBe(true);

		await click('#project-archive');

		expect(http.expectOne(`${URL}/restore`).request.method).toBe('POST');
	});
});
