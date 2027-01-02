/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
/* oxlint-disable import/max-dependencies -- the page puts a project and a task together */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Editor } from '@tiptap/core';
import { API_PATHS, plainTextToRichText, type TaskDetail } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { AttachmentUploads } from '#/files/attachment-uploads';
import { exampleFile } from '#/files/testing/fake-attachments-api';
import { ProjectsApi } from '#/projects/projects-api';
import { EXAMPLE_PROJECT, SECTIONS, TASKS } from '#/projects/testing/example-project';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { CommentDrafts } from '#/tasks/comment-drafts';
import { TaskRoute } from '#/tasks/task-route';
import { CHILD_ID, ERIKA, exampleDetail } from '#/tasks/testing/example-task';
import { settled } from '#/tasks/testing/settled';

const PROJECT_URL = `${API_PATHS.projects}/${EXAMPLE_PROJECT.id}`;
const PEOPLE_URL = `${PROJECT_URL}/people`;
const URL = `${API_PATHS.tasks}/${TASKS.gutter}`;
const OTHER_URL = `${API_PATHS.tasks}/${TASKS.hedge}`;
const COPY_ID = 'cccccccc-0000-4000-8000-000000000009';
const COPY_URL = `${API_PATHS.tasks}/${COPY_ID}`;
const NO_CONTENT = { status: 204, statusText: 'No Content' };
const NOT_FOUND = { status: 404, statusText: 'Not Found' };

const other = (): TaskDetail =>
	exampleDetail({ children: [], description: null, id: TASKS.hedge, name: 'Hecke schneiden' });

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	this.open = false;
}

/** Lets changes reach the page and the requests leave. */
async function turn(): Promise<void> {
	await settled();
	TestBed.tick();
	await settled();
	TestBed.tick();
}

const refusal = (code: string, status: number): [object, object] => [
	{ error: code },
	{ status, statusText: 'No' },
];

describe(TaskRoute, () => {
	let http: HttpTestingController;
	let session: FakeSession;
	let harness: RouterTestingHarness;
	let host: HTMLElement;

	beforeEach(() => {
		session = new FakeSession(BOARD_ME);
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([
					{
						children: [
							{ children: [], path: 'projekte/:id' },
							{ children: [], path: 'aufgaben/:id' },
						],
						component: TaskRoute,
						path: '',
					},
				]),
				{ provide: SessionStore, useValue: session },
				{ provide: SETTINGS_STORAGE, useValue: null },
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
	 * @param task - The answer for the first task.
	 */
	async function answer(task: TaskDetail = exampleDetail()): Promise<void> {
		// A read may cause the next one: the task, then its project and people.
		for (let round = 0; round < 3; round += 1) {
			// oxlint-disable-next-line eslint/no-await-in-loop -- one round after the other
			await turn();
			flush(URL, task);
			flush(OTHER_URL, other());
			flush(COPY_URL, exampleDetail({ children: [], id: COPY_ID }));
			flush(PROJECT_URL, EXAMPLE_PROJECT);
			flush(PEOPLE_URL, { people: [ERIKA] });
			flush(API_PATHS.projects, { projects: [] });
		}
		await TestBed.inject(ApplicationRef).whenStable();
	}

	async function open(address = `/aufgaben/${TASKS.gutter}`, task?: TaskDetail): Promise<void> {
		harness = await RouterTestingHarness.create();
		await harness.navigateByUrl(address, TaskRoute);
		const page = harness.routeNativeElement;
		assert(page);
		host = page;
		const root: unknown = harness.fixture.nativeElement;
		assert(root instanceof Node);
		document.body.append(root);
		await answer(task);
	}

	/**
	 * @param selector - What to look for on the page.
	 * @param kind - The kind of element it is.
	 * @returns The element.
	 */
	function find<T extends Element>(selector: string, kind: new () => T): T {
		const found = host.querySelector(selector);
		assert(found instanceof kind, selector);
		return found;
	}

	const input = (selector: string): HTMLInputElement => find(selector, HTMLInputElement);
	const element = (selector: string): HTMLElement => find(selector, HTMLElement);

	/**
	 * @param selector - A field for text: one line or several.
	 * @returns The field.
	 */
	function control(selector: string): HTMLInputElement | HTMLTextAreaElement {
		const found = element(selector);
		assert(found instanceof HTMLInputElement || found instanceof HTMLTextAreaElement, selector);
		return found;
	}

	function type(selector: string, value: string): HTMLInputElement | HTMLTextAreaElement {
		const field = control(selector);
		field.focus();
		field.value = value;
		field.dispatchEvent(new Event('input'));
		return field;
	}

	/** @returns The editor of the description. */
	function editor(): Editor {
		const textbox = host.querySelector<HTMLElement & { editor?: Editor }>(
			'#task-description .ProseMirror',
		);
		assert(textbox?.editor);
		return textbox.editor;
	}

	/**
	 * Replaces the whole description, as typing over it does.
	 *
	 * @param text - The new text.
	 */
	function write(text: string): void {
		editor()
			.chain()
			.selectAll()
			.insertContent({ content: [{ text, type: 'text' }], type: 'paragraph' })
			.run();
	}

	function leaveEditor(): void {
		editor().view.dom.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
	}

	function deletion(url: string): ReturnType<HttpTestingController['expectOne']> {
		return http.expectOne({ method: 'DELETE', url });
	}

	function patch(url = URL): ReturnType<HttpTestingController['expectOne']> {
		return http.expectOne((request) => request.method === 'PATCH' && request.url === url);
	}

	it('shows the task beside the list of its project', async () => {
		await open();

		expect(host.querySelector('app-task-list')).not.toBeNull();
		expect(control('#task-name').value).toBe('Dachrinne reinigen');
		expect(control('#task-due').value).toBe('2027-01-15');
		expect(editor().state.doc.childCount).toBe(2);
		expect(find('#task-description a', HTMLAnchorElement).href).toBe('https://example.org/angebot');
	});

	it('shows the links and the history in words and takes the focus', async () => {
		await open();

		expect(host.querySelector('.task-history')?.textContent).toContain('Gelöschte Person');
		expect(host.querySelector('.task-history')?.textContent).toContain('Abschnitt Zu erledigen');
		expect(document.activeElement?.id).toBe('task-panel-title');
	});

	it('says in the history whose comment was deleted', async () => {
		const event = { actor: ERIKA, at: '2027-01-08T10:00:00.000Z', kind: 'commentDeleted' } as const;
		const history = [
			{ ...event, author: ERIKA, id: '5' },
			{ ...event, author: { ...ERIKA, name: null }, id: '6' },
		];
		await open(undefined, exampleDetail({ history }));
		const shown = host.querySelector('.task-history')?.textContent;

		expect(shown).toContain('Erika Beispiel hat einen Kommentar von Erika Beispiel gelöscht.');
		expect(shown).toContain('Erika Beispiel hat einen Kommentar von Gelöschte Person gelöscht.');
	});

	it('names a file in the history only while it exists', async () => {
		const event = { actor: ERIKA, at: '2027-01-08T10:00:00.000Z' } as const;
		const history = [
			{ ...event, file: 'Angebot.pdf', id: '5', kind: 'attachmentAdded' as const },
			{ ...event, file: 'Plan.pdf', id: '6', kind: 'attachmentRemoved' as const },
			{ ...event, file: null, id: '7', kind: 'attachmentAdded' as const },
			{ ...event, file: null, id: '8', kind: 'attachmentRemoved' as const },
		];
		await open(undefined, exampleDetail({ history }));
		const shown = host.querySelector('.task-history')?.textContent;

		expect(shown).toContain('Erika Beispiel hat die Datei Angebot.pdf hinzugefügt.');
		expect(shown).toContain('Erika Beispiel hat die Datei Plan.pdf gelöscht.');
		expect(shown).toContain('Erika Beispiel hat eine Datei hinzugefügt.');
		expect(shown).toContain('Erika Beispiel hat eine Datei gelöscht.');
	});

	it('names a field in the history only while it exists', async () => {
		const event = { actor: ERIKA, at: '2027-01-08T10:00:00.000Z', kind: 'field' } as const;
		const history = [
			{ ...event, fieldName: 'Hersteller', id: '5' },
			{ ...event, fieldName: null, id: '6' },
		];
		await open(undefined, exampleDetail({ history }));
		const shown = host.querySelector('.task-history')?.textContent;

		expect(shown).toContain('Erika Beispiel hat das Feld Hersteller geändert.');
		expect(shown).toContain('Erika Beispiel hat ein Feld geändert.');
	});

	it.each([
		{ body: { name: 'Rinne' }, field: '#task-name', value: '  Rinne  ' },
		{ body: { due: '2027-02-01' }, field: '#task-due', value: '2027-02-01' },
		{ body: { due: null }, field: '#task-due', value: '' },
	])('saves $body when the field is left', async ({ body, field, value }) => {
		await open();
		type(field, value).blur();
		await turn();
		const request = patch();

		expect(request.request.body).toStrictEqual(body);

		request.flush(null, NO_CONTENT);
		await answer(exampleDetail(body));
		element(field).focus();
		element(field).blur();
		await turn();
		http.expectNone(URL);
	});

	it('saves the description when the editor is left, and only a change of it', async () => {
		await open();
		leaveEditor();
		await turn();
		http.expectNone(URL);

		write('Neu');
		leaveEditor();
		await turn();
		const request = patch();
		const description = plainTextToRichText('Neu');

		expect(request.request.body).toStrictEqual({ description });

		request.flush(null, NO_CONTENT);
		await answer(exampleDetail({ description }));
		leaveEditor();
		await turn();
		http.expectNone(URL);
	});

	it('saves an emptied description as none', async () => {
		await open();
		editor().commands.clearContent(true);
		leaveEditor();
		await turn();

		expect(patch().request.body).toStrictEqual({ description: null });
	});

	it('keeps the typed description through a load and the answer to an earlier save', async () => {
		await open();
		write('Eins');
		leaveEditor();
		await turn();
		const request = patch();
		write('Eins und zwei');
		request.flush(null, NO_CONTENT);
		await answer(exampleDetail({ description: plainTextToRichText('Eins') }));

		expect(editor().state.doc.textContent).toBe('Eins und zwei');
	});

	it('says that a description is too long and keeps it, without sending it', async () => {
		await open();
		write('a'.repeat(10_001));
		leaveEditor();
		await turn();

		http.expectNone(URL);

		expect(element('#task-description-error').textContent).toContain(
			'Der Text ist zu lang oder zu stark gegliedert.',
		);
		expect(editor().state.doc.textContent).toHaveLength(10_001);
		expect(editor().view.dom.getAttribute('aria-invalid')).toBe('true');
		expect(editor().view.dom.getAttribute('aria-describedby')).toBe('task-description-error');
	});

	it('keeps a refused description in the editor', async () => {
		await open();
		write('Neu');
		leaveEditor();
		await turn();
		patch().flush({ error: 'request_failed' }, { status: 500, statusText: 'Error' });
		await answer();

		expect(editor().state.doc.textContent).toBe('Neu');
		expect(element('#task-description-error').textContent).toContain('nicht geklappt');
	});

	it.each([
		{ reason: 'Dafür fehlt dir das Recht', text: 'Neue Notiz' },
		{ reason: 'Der Text ist zu lang oder zu stark gegliedert.', text: 'a'.repeat(10_001) },
	])('gives the plain text when it is lost with the panel: $reason', async ({ reason, text }) => {
		await open();
		write(text);
		await harness.navigateByUrl(`/projekte/${EXAMPLE_PROJECT.id}`);
		await turn();
		// Over the limit nothing is sent.
		for (const request of http.match((sent) => sent.method === 'PATCH')) {
			request.flush(...refusal('forbidden', 403));
		}
		await answer();

		expect(host.textContent).toContain(`Deine Eingabe: ${text}`);

		const alert = host.querySelector('[role="alert"]')?.textContent;

		expect(alert).toContain('Beschreibung');
		expect(alert).toContain(reason);
	});

	it('saves the priority and a new responsible role when changed', async () => {
		await open();
		const priority = find('#task-priority', HTMLSelectElement);
		priority.value = 'low';
		priority.dispatchEvent(new Event('change'));
		await turn();
		const first = patch();

		expect(first.request.body).toStrictEqual({ priority: 'low' });

		element('#task-responsible-role-house_staff').click();
		await turn();
		// One after the other, so they arrive in the order they were made.
		http.expectNone(URL);
		first.flush(null, NO_CONTENT);
		await turn();

		expect(patch().request.body).toStrictEqual({
			responsible: [
				{ id: 'bbbbbbbb-0000-4000-8000-000000000001', kind: 'person' },
				{ kind: 'role', role: 'board' },
				{ kind: 'role', role: 'house_staff' },
			],
		});
	});

	it('offers people and the three roles, and marks who can no longer be chosen', async () => {
		await open();
		const picker = find('#task-responsible', HTMLElement);

		expect(picker.textContent).toContain('Erika Beispiel');
		expect(picker.querySelectorAll('input[id^="task-responsible-role-"]')).toHaveLength(3);
		expect(picker.textContent).toContain('Nicht mehr wählbar');
		expect(input('#task-responsible-person-bbbbbbbb-0000-4000-8000-000000000001').checked).toBe(
			true,
		);
	});

	it('shows a refusal next to the field, keeps the text and does not take the focus', async () => {
		await open();
		type('#task-name', 'Rinne').blur();
		element('#task-due').focus();
		await turn();
		patch().flush({ error: 'request_failed' }, { status: 500, statusText: 'Error' });
		await answer();

		expect(control('#task-name').value).toBe('Rinne');
		expect(find('#task-name-error', HTMLElement).textContent).toContain('nicht geklappt');
		expect(document.activeElement?.id).toBe('task-due');
	});

	it('refuses an empty name without sending it', async () => {
		await open();
		type('#task-name', '  ').blur();
		await turn();

		http.expectNone(URL);

		expect(control('#task-name').value).toBe('  ');
		expect(host.querySelector('#task-name-error')).not.toBeNull();
	});

	it('does not replace typed text with a load', async () => {
		await open();
		type('#task-name', 'Rinne');
		TestBed.inject(ProjectsApi).reload();
		await answer(exampleDetail({ name: 'Anderer Name' }));

		expect(control('#task-name').value).toBe('Rinne');
	});

	it('saves what was typed to the task it was typed in, when the task changes', async () => {
		await open();
		type('#task-name', 'Rinne');
		await harness.navigateByUrl(`/aufgaben/${TASKS.hedge}`);
		await turn();
		const request = patch();

		expect(request.request.body).toStrictEqual({ name: 'Rinne' });

		await answer();

		expect(control('#task-name').value).toBe('Hecke schneiden');

		http.expectNone((sent) => sent.method === 'PATCH');
	});

	it('says so when a save is refused after the task was closed', async () => {
		await open();
		type('#task-name', 'Rinne');
		await harness.navigateByUrl(`/projekte/${EXAMPLE_PROJECT.id}`);
		await turn();
		patch().flush({ error: 'forbidden' }, { status: 403, statusText: 'No' });
		await answer();

		expect(host.querySelector('[role="alert"]')?.textContent).toContain(
			'Dafür fehlt dir das Recht',
		);
		expect(host.textContent).toContain('Deine Eingabe: Rinne');
	});

	it('keeps what was typed visible when the right to write is taken away', async () => {
		await open();
		type('#task-name', 'Rinne');
		TestBed.inject(ProjectsApi).reload();
		await answer(exampleDetail({ level: 'read' }));

		const panel = find('app-task-panel', HTMLElement);

		expect(panel.querySelector('#task-name')).toBeNull();
		expect(panel.textContent).toContain('Deine Eingabe: Rinne');

		for (const request of http.match((sent) => sent.method === 'PATCH')) {
			request.flush({ error: 'forbidden' }, { status: 403, statusText: 'No' });
		}
	});

	it('does not show one account what another one could not save', async () => {
		await open();
		type('#task-name', 'Rinne');
		await harness.navigateByUrl(`/projekte/${EXAMPLE_PROJECT.id}`);
		await turn();
		const request = patch();
		session.set(ADMIN_ME);
		request.flush({ error: 'forbidden' }, { status: 403, statusText: 'No' });
		await answer();

		expect(host.textContent).not.toContain('Rinne');
	});

	it('deletes only after the saves on their way', async () => {
		await open();
		type('#task-name', 'Rinne').blur();
		find('#task-delete', HTMLButtonElement).click();
		find('#task-delete-confirm', HTMLButtonElement).click();
		await turn();
		const save = patch();
		http.expectNone((sent) => sent.method === 'DELETE');
		save.flush(null, NO_CONTENT);
		await turn();

		expect(http.expectOne((sent) => sent.method === 'DELETE').request.url).toBe(URL);
	});

	it('does not send for another account what was typed', async () => {
		await open();
		type('#task-name', 'Rinne');
		session.set(ADMIN_ME);
		await answer();

		http.expectNone((sent) => sent.method === 'PATCH');

		expect(control('#task-name').value).toBe('Dachrinne reinigen');
	});

	it('returns to the project with a message when the task was deleted elsewhere', async () => {
		await open();
		TestBed.inject(ProjectsApi).reload();
		await turn();
		http.expectOne(URL).flush({ error: 'not_found' }, NOT_FOUND);
		await answer();

		expect(TestBed.inject(Router).url).toBe(`/projekte/${EXAMPLE_PROJECT.id}`);
		expect(host.querySelector('app-task-panel')).toBeNull();
		expect(host.textContent).toContain('Die Aufgabe ist nicht mehr da');
	});

	const alerts = (): string =>
		[...host.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent).join(' ');

	/** @returns The editor of the new comment. */
	function commentEditor(): Editor {
		const textbox = host.querySelector<HTMLElement & { editor?: Editor }>(
			'#comment-editor-new .ProseMirror',
		);
		assert(textbox?.editor);
		return textbox.editor;
	}

	const write404 = async (): Promise<void> => {
		TestBed.inject(ProjectsApi).reload();
		await turn();
		http.expectOne(URL).flush({ error: 'not_found' }, NOT_FOUND);
		await answer();
	};

	it('shows a half-written comment on a task deleted elsewhere and forgets it', async () => {
		await open();
		commentEditor().commands.insertContent('Halber Kommentar');
		await turn();
		await write404();

		expect(host.querySelector('app-task-panel')).toBeNull();
		expect(alerts()).toContain('Kommentare');
		expect(host.textContent).toContain('Deine Eingabe: Halber Kommentar');
		expect(TestBed.inject(CommentDrafts).any()).toBe(false);
	});

	it('shows open edits and what was written on known sub-tasks of a gone task', async () => {
		await open();
		const drafts = TestBed.inject(CommentDrafts);
		const edit = drafts.key(TASKS.gutter, 'c1');
		const before = plainTextToRichText('Alt');
		assert(before);
		drafts.open(edit, before);
		drafts.set(edit, plainTextToRichText('Halbe Änderung'));
		drafts.open(drafts.key(TASKS.gutter, 'c2'), before);
		drafts.set(drafts.key(CHILD_ID), plainTextToRichText('Zum Laub'));
		await write404();

		expect(host.textContent).toContain('Deine Eingabe: Halbe Änderung');
		expect(host.textContent).toContain('Deine Eingabe: Zum Laub');
		expect(host.textContent).not.toContain('Deine Eingabe: Alt');
		expect(drafts.any()).toBe(false);
	});

	it('names the files that did not reach a task deleted elsewhere', async () => {
		await open();
		TestBed.inject(AttachmentUploads).add({ id: TASKS.gutter, kind: 'task' }, [
			exampleFile('Angebot.pdf'),
		]);
		await write404();

		expect(host.textContent).toContain('Dateien: nicht gespeichert.');
		expect(host.textContent).toContain('Deine Eingabe: Angebot.pdf');
	});

	it('reports a comment on its way once, and does not ask before leaving afterwards', async () => {
		await open();
		commentEditor().commands.insertContent('Unterwegs');
		await turn();
		element('#comment-send').click();
		await turn();
		const sent = http.expectOne({ method: 'POST', url: `${URL}/comments` });
		commentEditor().commands.insertContent('Noch getippt');
		await turn();
		await write404();

		expect(host.textContent).toContain('Deine Eingabe: Noch getippt');

		sent.flush(...refusal('not_found', 404));
		await answer();

		expect(host.textContent.split('Deine Eingabe: Unterwegs')).toHaveLength(2);
		expect(TestBed.inject(CommentDrafts).any()).toBe(false);
	});

	it('shows the not-found page for a task that does not exist', async () => {
		harness = await RouterTestingHarness.create();
		await harness.navigateByUrl(`/aufgaben/${TASKS.gutter}`, TaskRoute);
		const page = harness.routeNativeElement;
		assert(page);
		await turn();
		http.expectOne(URL).flush({ error: 'not_found' }, NOT_FOUND);
		http.expectOne(API_PATHS.projects).flush({ projects: [] });
		await turn();

		expect(page.querySelector('app-not-found-page')).not.toBeNull();
	});

	it('keeps the task through a failed load', async () => {
		await open();
		TestBed.inject(ProjectsApi).reload();
		await turn();
		http.expectOne(URL).error(new ProgressEvent('error'));
		await answer();

		expect(control('#task-name').value).toBe('Dachrinne reinigen');
		expect(host.textContent).toContain('konnte nicht neu geladen werden');
	});

	it('closes and returns the focus to the row', async () => {
		await open();
		find('#task-panel-close', HTMLButtonElement).click();
		await answer();

		expect(TestBed.inject(Router).url).toBe(`/projekte/${EXAMPLE_PROJECT.id}`);
		expect(document.activeElement?.id).toBe(`task-link-${TASKS.gutter}`);
	});

	it('asks before deleting and says that it cannot be undone', async () => {
		await open();
		find('#task-delete', HTMLButtonElement).click();
		const dialog = find('dialog', HTMLDialogElement);

		expect(dialog.open).toBe(true);
		expect(dialog.textContent).toContain('Das kann nicht rückgängig gemacht werden');

		find('#task-delete-confirm', HTMLButtonElement).click();
		await turn();
		const request = http.expectOne(URL);

		expect(request.request.method).toBe('DELETE');

		request.flush(null, NO_CONTENT);
		await turn();
		for (const read of http.match(URL)) read.flush({ error: 'not_found' }, NOT_FOUND);
		await answer();

		expect(TestBed.inject(Router).url).toBe(`/projekte/${EXAMPLE_PROJECT.id}`);
		expect(host.textContent).not.toContain('Die Aufgabe ist nicht mehr da');
	});

	it.each([
		{ archived: false, level: 'write' as const },
		{ archived: true, level: 'delete' as const },
	])('offers no deletion with $level, archived: $archived', async (changes) => {
		await open(undefined, exampleDetail(changes));

		expect(host.querySelector('#task-delete')).toBeNull();
	});

	it('shows everything without inputs with read', async () => {
		await open(undefined, exampleDetail({ level: 'read' }));
		const panel = find('app-task-panel', HTMLElement);

		// The input for the browser's choice of files is always there, and hidden.
		expect(
			panel.querySelectorAll('input:not([hidden]), select, textarea, app-rich-text-editor'),
		).toHaveLength(0);
		expect(panel.textContent).toContain('Vor dem Winter.');
		expect(panel.textContent).toContain('Max Muster');
		expect(panel.textContent).toContain('Laub entfernen');
		expect(panel.querySelector<HTMLAnchorElement>('app-rich-text-view a')?.href).toBe(
			'https://example.org/angebot',
		);
	});

	it('adds, completes and opens sub-tasks', async () => {
		await open();
		element(`#subtask-check-${CHILD_ID}`).click();
		await turn();
		http.expectOne(`${API_PATHS.tasks}/${CHILD_ID}/complete`).flush(null, NO_CONTENT);
		await answer();
		const field = type('#subtask-new', 'Sieb reinigen');
		assert(field instanceof HTMLInputElement);
		field.form?.requestSubmit();
		await turn();
		const created = http.expectOne(`${PROJECT_URL}/tasks`);

		expect(created.request.body).toStrictEqual({ name: 'Sieb reinigen', parentId: TASKS.gutter });
		expect(field.value).toBe('');

		expect(find(`#subtask-link-${CHILD_ID}`, HTMLAnchorElement).getAttribute('href')).toBe(
			`/aufgaben/${CHILD_ID}`,
		);
	});

	it('completes the task itself', async () => {
		await open();
		element('#task-done').click();
		await turn();

		expect(http.expectOne(`${URL}/complete`).request.method).toBe('POST');
	});

	function escape(selector: string): void {
		element(selector).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
	}

	it('replaces the address of a deleted task and leads away when it is visited again', async () => {
		await open();
		find('#task-delete', HTMLButtonElement).click();
		find('#task-delete-confirm', HTMLButtonElement).click();
		await turn();
		http.expectOne(URL).flush(null, NO_CONTENT);
		await answer();
		const router = TestBed.inject(Router);

		expect(router.lastSuccessfulNavigation()?.extras.replaceUrl).toBe(true);

		await harness.navigateByUrl(`/aufgaben/${TASKS.gutter}`);
		await turn();
		http.expectOne(URL).flush(...refusal('not_found', 404));
		await answer();

		expect(router.url).toBe(`/projekte/${EXAMPLE_PROJECT.id}`);
		expect(host.textContent).toContain('Die Aufgabe ist nicht mehr da');
	});

	it('keeps the text of a save that found the task gone, without its name', async () => {
		await open();
		type('#task-name', 'Rinne').blur();
		await turn();
		patch().flush(...refusal('not_found', 404));
		await turn();
		http.expectOne(URL).flush(...refusal('not_found', 404));
		await answer();

		expect(host.querySelector('app-task-panel')).toBeNull();
		expect(host.textContent).toContain('Deine Eingabe: Rinne');
		expect(alerts()).toContain('Name: nicht gespeichert');
		expect(alerts()).not.toContain('Dachrinne');
	});

	it('keeps the name of a new sub-task whose parent is gone', async () => {
		await open();
		const field = type('#subtask-new', 'Sieb reinigen');
		assert(field instanceof HTMLInputElement);
		field.form?.requestSubmit();
		await turn();
		http.expectOne(`${PROJECT_URL}/tasks`).flush(...refusal('not_found', 404));
		await turn();
		http.expectOne(URL).flush(...refusal('not_found', 404));
		await answer();

		expect(host.textContent).toContain('Deine Eingabe: Sieb reinigen');
	});

	it('shows an unsaved date the German way', async () => {
		await open();
		type('#task-due', '2027-02-01').blur();
		await turn();
		patch().flush(...refusal('request_failed', 500));
		await answer();
		element('#task-panel-close').click();
		await answer();

		expect(host.textContent).toContain('Deine Eingabe: 01.02.2027');
	});

	it('names the sub-task when its change is refused after the panel has gone', async () => {
		await open();
		element(`#subtask-check-${CHILD_ID}`).click();
		await turn();
		await harness.navigateByUrl(`/projekte/${EXAMPLE_PROJECT.id}`);
		await turn();
		http.expectOne(`${API_PATHS.tasks}/${CHILD_ID}/complete`).flush(...refusal('forbidden', 403));
		await answer();

		expect(alerts()).toContain('Laub entfernen');
		expect(alerts()).not.toContain('Dachrinne');
	});

	const changes = (): unknown[] => http.match((sent) => sent.method === 'PATCH');

	it.each([
		{
			leave: async () => {
				escape('#task-due');
				await turn();
			},
			way: 'Escape',
		},
		{
			leave: async () => harness.navigateByUrl(`/projekte/${EXAMPLE_PROJECT.id}`),
			way: 'the address',
		},
	])('never sends a half-typed year, leaving by $way', async ({ leave }) => {
		await open();
		type('#task-due', '0002-01-15');
		await leave();
		await answer();

		expect(changes()).toHaveLength(0);
	});

	it('never sends a date that is unfinished after one was typed', async () => {
		await open();
		type('#task-due', '2027-02-01');
		const field = type('#task-due', '');
		Object.defineProperty(field, 'validity', { value: { badInput: true } });
		escape('#task-due');
		await answer();

		expect(changes()).toHaveLength(0);
	});

	it.each([
		{ body: { due: null }, typed: ['2027-02-01', ''] },
		{ body: { due: '2027-02-01' }, typed: ['2027-02-01'] },
	])('sends $body when Escape closes the panel from the date', async ({ body, typed }) => {
		await open();
		for (const value of typed) type('#task-due', value);
		escape('#task-due');
		await turn();

		expect(patch().request.body).toStrictEqual(body);
		expect(TestBed.inject(Router).url).toBe(`/projekte/${EXAMPLE_PROJECT.id}`);
	});

	it('closes an open choice with Escape and keeps the panel', async () => {
		await open();
		const picker = find('#task-responsible', HTMLDetailsElement);
		picker.open = true;
		escape('#task-responsible-role-board');
		await turn();

		expect(picker.open).toBe(false);
		expect(TestBed.inject(Router).url).toBe(`/aufgaben/${TASKS.gutter}`);
	});

	it('leaves Escape to the delete dialog', async () => {
		await open();
		find('#task-delete', HTMLButtonElement).click();
		escape('#task-delete-confirm');
		await turn();

		expect(TestBed.inject(Router).url).toBe(`/aufgaben/${TASKS.gutter}`);
	});

	it.each([
		{ parentId: null, subtasks: true },
		{ parentId: TASKS.hedge, subtasks: false },
	])('mentions sub-tasks before deleting: $subtasks', async ({ parentId, subtasks }) => {
		await open(undefined, exampleDetail({ parentId }));

		expect(find('dialog', HTMLDialogElement).textContent.includes('mitgelöscht')).toBe(subtasks);
	});

	it('shows the priority with an icon and a word to a reader', async () => {
		await open(undefined, exampleDetail({ level: 'read' }));
		const priority = find('.panel-priority', HTMLElement);

		expect(priority.querySelector('wg-icon')).not.toBeNull();
		expect(priority.textContent).toContain('Hoch');
	});

	it('keeps refused text when switching straight to another task', async () => {
		await open();
		type('#task-name', 'Rinne').blur();
		await turn();
		patch().flush(...refusal('request_failed', 500));
		await answer();
		await harness.navigateByUrl(`/aufgaben/${TASKS.hedge}`);
		await answer();

		expect(control('#task-name').value).toBe('Hecke schneiden');
		expect(alerts()).toContain('Dachrinne reinigen');
		expect(host.textContent).toContain('Deine Eingabe: Rinne');
	});

	it.each([
		{ answered: 'agreed', body: null, options: NO_CONTENT },
		{
			answered: 'refused',
			body: { error: 'forbidden' },
			options: { status: 403, statusText: 'No' },
		},
	])(
		'keeps another deletion in mind when an earlier one is $answered',
		async ({ body, options }) => {
			await open();
			find('#task-delete', HTMLButtonElement).click();
			find('#task-delete-confirm', HTMLButtonElement).click();
			await turn();
			const earlier = deletion(URL);
			await harness.navigateByUrl(`/aufgaben/${TASKS.hedge}`);
			await answer();
			find('#task-delete', HTMLButtonElement).click();
			find('#task-delete-confirm', HTMLButtonElement).click();
			await turn();
			deletion(OTHER_URL);
			earlier.flush(body, options);
			await turn();
			// The task is gone on the server before the answer of its deletion is here.
			TestBed.inject(ProjectsApi).reload();
			await turn();
			for (const read of http.match(OTHER_URL)) read.flush(...refusal('not_found', 404));
			await answer();

			expect(host.textContent).not.toContain('Die Aufgabe ist nicht mehr da');
		},
	);

	const copyRequests = (): ReturnType<HttpTestingController['match']> =>
		http.match((request) => request.url === `${URL}/duplicate`);

	function copyRequest(): ReturnType<HttpTestingController['expectOne']> {
		return http.expectOne({ method: 'POST', url: `${URL}/duplicate` });
	}

	const button = (): HTMLButtonElement => find('#task-duplicate', HTMLButtonElement);
	const confirm = (): HTMLButtonElement => find('#task-duplicate-confirm', HTMLButtonElement);

	async function openDialog(task?: TaskDetail): Promise<void> {
		await open(undefined, task);
		button().click();
		await answer(task);
	}

	async function addRefusedSubtask(): Promise<void> {
		type('#subtask-new', 'Moos entfernen');
		element('.panel-add button').click();
		await turn();
		http
			.expectOne({ method: 'POST', url: `${PROJECT_URL}/tasks` })
			.flush(...refusal('request_failed', 500));
	}

	describe('duplicating', () => {
		const CREATED = { status: 201, statusText: 'Created' };

		it.each([{ level: 'read' as const }, { archived: true }])(
			'is not offered with $level$archived',
			async (differs) => {
				await open(undefined, exampleDetail(differs));

				expect(host.querySelector('#task-duplicate')).toBeNull();
			},
		);

		it('asks for the section of a task, with its own preselected', async () => {
			await openDialog(exampleDetail({ sectionId: SECTIONS.progress }));
			const select = find('#duplicate-section', HTMLSelectElement);

			expect(select.value).toBe(SECTIONS.progress);
			expect(select.options).toHaveLength(3);
			expect(copyRequests()).toHaveLength(0);
		});

		it('opens the copy and says so', async () => {
			await openDialog();
			const select = find('#duplicate-section', HTMLSelectElement);
			select.value = SECTIONS.done;
			confirm().click();
			await turn();
			const request = copyRequest();

			expect(request.request.body).toStrictEqual({ sectionId: SECTIONS.done });

			request.flush({ id: COPY_ID }, CREATED);
			await answer();

			expect(TestBed.inject(Router).url).toBe(`/aufgaben/${COPY_ID}`);
			expect(host.querySelector('[role="status"]')?.textContent).toContain(
				'„Dachrinne reinigen“ ist kopiert.',
			);
			expect(host.querySelector('#task-duplicate-confirm')).toBeNull();

			await harness.navigateByUrl(`/aufgaben/${TASKS.hedge}`);
			await answer();

			expect(host.textContent).not.toContain('ist kopiert');
		});

		it('copies a sub-task at once', async () => {
			await open(undefined, exampleDetail({ parentId: TASKS.hedge, sectionId: null }));
			button().click();
			await turn();
			const request = copyRequest();

			expect(request.request.body).toStrictEqual({});
			expect(host.querySelector('#duplicate-section')).toBeNull();

			request.flush({ id: COPY_ID }, CREATED);
			await answer();

			expect(TestBed.inject(Router).url).toBe(`/aufgaben/${COPY_ID}`);
		});

		it('keeps a refusal in the dialog', async () => {
			await openDialog();
			confirm().click();
			await turn();
			copyRequest().flush(...refusal('forbidden', 403));
			await answer();

			expect(find('dialog[open]', HTMLDialogElement).textContent).toContain(
				'Dafür fehlt dir das Recht',
			);
			expect(TestBed.inject(Router).url).toBe(`/aufgaben/${TASKS.gutter}`);
		});

		it('creates one copy on a double click', async () => {
			await openDialog();
			confirm().click();
			confirm().click();
			await turn();

			expect(copyRequests()).toHaveLength(1);
		});

		it('creates one copy of a sub-task on a double click', async () => {
			await open(undefined, exampleDetail({ parentId: TASKS.hedge, sectionId: null }));
			button().click();
			button().click();
			await turn();

			expect(copyRequests()).toHaveLength(1);
		});

		it('waits for the saves before it copies, also for text that was not left', async () => {
			await openDialog();
			type('#task-name', 'Rinne');
			confirm().click();
			await turn();
			const save = patch();

			expect(save.request.body).toStrictEqual({ name: 'Rinne' });
			expect(copyRequests()).toHaveLength(0);

			save.flush(null, NO_CONTENT);
			await turn();

			expect(copyRequests()).toHaveLength(1);
		});

		it('does not copy what could not be saved', async () => {
			await openDialog();
			type('#task-name', 'Rinne').blur();
			confirm().click();
			await turn();
			patch().flush(...refusal('request_failed', 500));
			await answer();

			expect(copyRequests()).toHaveLength(0);
			expect(find('dialog[open]', HTMLDialogElement).textContent).toContain(
				'Nicht kopiert: Name ist noch nicht gespeichert.',
			);
		});

		it('reports a refusal of a sub-task copy after the panel is closed', async () => {
			await open(undefined, exampleDetail({ parentId: TASKS.hedge, sectionId: null }));
			button().click();
			await turn();
			await harness.navigateByUrl(`/projekte/${EXAMPLE_PROJECT.id}`);
			await answer();
			copyRequest().flush(...refusal('forbidden', 403));
			await answer();

			expect(alerts()).toContain('Duplizieren');
		});

		it.each([
			{ changed: { level: 'read' as const }, code: 'forbidden', text: 'fehlt dir das Recht' },
			{ changed: { archived: true }, code: 'project_archived', text: 'archiviert' },
		])(
			'still says why after the reload took the right to write: $code',
			async ({ changed, code, text }) => {
				await openDialog();
				confirm().click();
				await turn();
				copyRequest().flush(...refusal(code, 403));
				await answer(exampleDetail(changed));

				expect(host.querySelector('#task-duplicate')).toBeNull();
				expect(find('dialog[open]', HTMLDialogElement).textContent).toContain(text);
			},
		);

		it('still says why a sub-task was not copied after the right to write is gone', async () => {
			const subtask = { parentId: TASKS.hedge, sectionId: null };
			await open(undefined, exampleDetail(subtask));
			button().click();
			await turn();
			copyRequest().flush(...refusal('forbidden', 403));
			await answer(exampleDetail({ ...subtask, level: 'read' }));

			expect(host.querySelector('#task-duplicate')).toBeNull();
			expect(alerts()).toContain('fehlt dir das Recht');
		});

		it('does not copy while a sub-task could not be added', async () => {
			await openDialog();
			await addRefusedSubtask();
			confirm().click();
			await answer();

			expect(copyRequests()).toHaveLength(0);
			expect(find('dialog[open]', HTMLDialogElement).textContent).toContain(
				'Nicht kopiert: Unteraufgabe ist noch nicht gespeichert.',
			);
		});

		it('copies again once the refused sub-task is cleared from its field', async () => {
			await openDialog();
			await addRefusedSubtask();
			await answer();
			type('#subtask-new', '');
			confirm().click();
			await turn();

			expect(copyRequests()).toHaveLength(1);
		});

		async function copyAndOpen(): Promise<void> {
			await openDialog();
			confirm().click();
			await turn();
			copyRequest().flush({ id: COPY_ID }, CREATED);
			await answer();
		}

		it('says it once, not again when the copy is opened later', async () => {
			await copyAndOpen();
			await harness.navigateByUrl(`/projekte/${EXAMPLE_PROJECT.id}`);
			await answer();
			await harness.navigateByUrl(`/aufgaben/${COPY_ID}`);
			await answer();

			expect(host.textContent).not.toContain('ist kopiert');
		});

		it('does not tell another account of the copy', async () => {
			await copyAndOpen();
			session.set(ADMIN_ME);
			await answer();

			expect(host.textContent).not.toContain('ist kopiert');
		});

		it('forgets a refusal when the dialog is cancelled', async () => {
			await openDialog();
			confirm().click();
			await turn();
			copyRequest().flush(...refusal('request_failed', 500));
			await answer();
			const dialog = find('dialog[open]', HTMLDialogElement);
			dialog.querySelector<HTMLButtonElement>('button[type="button"]')?.click();
			// The test DOM does not send it.
			dialog.dispatchEvent(new Event('close'));
			await turn();

			expect(host.querySelector('app-duplicate-dialog')).toBeNull();
			expect(alerts()).not.toContain('nicht geklappt');
		});

		it('does not open the copy of a sub-task that is being deleted', async () => {
			await open(undefined, exampleDetail({ parentId: TASKS.hedge, sectionId: null }));
			button().click();
			await turn();
			find('#task-delete', HTMLButtonElement).click();
			find('#task-delete-confirm', HTMLButtonElement).click();
			await turn();
			copyRequest().flush({ id: COPY_ID }, CREATED);
			await turn();

			expect(TestBed.inject(Router).url).toBe(`/aufgaben/${TASKS.gutter}`);

			deletion(URL).flush(null, NO_CONTENT);
			await answer();

			expect(TestBed.inject(Router).url).toBe(`/aufgaben/${TASKS.hedge}`);
			expect(host.textContent).not.toContain('ist kopiert');
		});
	});
});
