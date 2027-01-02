/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { Attachment, TaskDetail } from '@wegweiser/shared';
import { assert, beforeEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession, provideFakeSession } from '#/auth/testing/fake-session-store';
import {
	type AttachmentAnswers,
	exampleFile,
	type FakeAttachmentsApi,
	provideAttachments,
} from '#/files/testing/fake-attachments-api';
import { TASKS } from '#/projects/testing/example-project';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { guardFileDrops } from '#/shell/file-drop-guard';
import { LostSaves } from '#/tasks/lost-saves';
import { TaskAttachments } from '#/tasks/task-attachments';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { exampleAttachment, exampleDetail } from '#/tasks/testing/example-task';
import { settled } from '#/tasks/testing/settled';

const QUOTE = exampleAttachment('a1', 'Angebot.pdf', { size: 1_572_864 });
const PHOTO = exampleAttachment('a2', 'Rinne.jpg', {
	uploader: { active: false, id: 'bbbbbbbb-0000-4000-8000-000000000009', name: null },
});

interface Rendered {
	readonly api: FakeAttachmentsApi;
	readonly fixture: ComponentFixture<TaskAttachments>;
	readonly host: HTMLElement;
}

const withFiles = (attachments: Attachment[], changes: Partial<TaskDetail> = {}): TaskDetail =>
	exampleDetail({ attachments, level: 'write', ...changes });

async function render(
	changes: Partial<TaskDetail> = {},
	answers: AttachmentAnswers = {},
): Promise<Rendered> {
	let api: FakeAttachmentsApi | undefined;
	TestBed.configureTestingModule({
		providers: [
			provideProjects(),
			provideAttachments(answers, (fake) => {
				api = fake;
			}),
			provideFakeSession(BOARD_ME),
			TaskRouteState,
			TaskSaves,
		],
	});
	const fixture = TestBed.createComponent(TaskAttachments);
	fixture.componentRef.setInput('task', withFiles([QUOTE, PHOTO], changes));
	await fixture.whenStable();
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	document.body.append(host);
	onTestFinished(() => {
		fixture.destroy();
		host.remove();
	});
	assert(api);
	return { api, fixture, host };
}

function find(host: Element, selector: string): HTMLElement {
	const element = host.querySelector<HTMLElement>(selector);
	assert(element, selector);
	return element;
}

async function through(fixture: ComponentFixture<unknown>): Promise<void> {
	await settled();
	await fixture.whenStable();
}

/**
 * Chooses files as the dialog of the browser does.
 *
 * @param rendered - The block.
 * @param files - The files.
 */
async function choose(rendered: Rendered, ...files: readonly File[]): Promise<void> {
	const input = find(rendered.host, 'input[type="file"]');
	Object.defineProperty(input, 'files', { configurable: true, value: files });
	input.dispatchEvent(new Event('change'));
	await through(rendered.fixture);
}

/**
 * @param type - The kind of event.
 * @param types - What is dragged.
 * @param files - The files of a drop.
 * @returns The event; the test DOM has no `DragEvent` with data.
 */
function dragged(type: string, types: readonly string[], files: readonly File[] = []): Event {
	const event = new Event(type, { bubbles: true, cancelable: true });
	Object.defineProperty(event, 'dataTransfer', { value: { files, types } });
	return event;
}

const rows = (host: HTMLElement): string[] =>
	[...host.querySelectorAll('.upload')].map((row) => row.textContent);

async function remove({ fixture, host }: Rendered, id: string): Promise<void> {
	const button = find(host, `[data-delete="${id}"]`);
	button.focus();
	button.click();
	await fixture.whenStable();
	find(host, '#file-delete-confirm').click();
	// The browser returns the focus to the button that opened the dialog.
	button.focus();
	await through(fixture);
}

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	this.open = false;
}

describe(TaskAttachments, () => {
	beforeEach(() => {
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
	});

	it('lists the files with size, person and date, each as a download', async () => {
		const { host } = await render();
		const [first, second] = host.querySelectorAll('.file');

		expect(first.textContent.replaceAll('\u00A0', ' ')).toMatch(
			/Angebot\.pdf.*1,5 MB.*Erika Beispiel.*08\.01\.2027/su,
		);
		expect(second.textContent).toContain('Gelöschte Person');

		const link = find(first, 'a');

		expect(link.getAttribute('href')).toBe('/api/attachments/a1/file');
		expect(link.hasAttribute('download')).toBe(true);
	});

	it.each([
		{ changes: { level: 'comment' as const }, name: 'below write' },
		{ changes: { level: 'read' as const }, name: 'at read' },
		{ changes: { archived: true }, name: 'in an archived project' },
	])('only lets files be downloaded $name', async ({ changes }) => {
		const { api, fixture, host } = await render(changes);

		expect(host.querySelectorAll('a')).toHaveLength(2);
		expect(host.querySelector('button, input:not([hidden])')).toBeNull();

		// The page around keeps the browser from opening the file.
		onTestFinished(guardFileDrops(globalThis));
		const drop = dragged('drop', ['Files'], [exampleFile('a.pdf')]);
		find(host, 'section').dispatchEvent(drop);
		await through(fixture);

		expect(drop.defaultPrevented).toBe(true);
		expect(api.calls).toStrictEqual([]);
	});

	it('says that files are switched off, and offers neither adding nor downloading', async () => {
		const { host } = await render({ attachmentsEnabled: false });

		expect(host.textContent).toContain('weder angehängt noch geöffnet');
		expect(host.textContent).toContain('Angebot.pdf');
		expect(host.querySelector('a, input:not([hidden]), #file-add')).toBeNull();
	});

	it('offers nothing in an archived project while files are switched off', async () => {
		const { host } = await render({ archived: true, attachmentsEnabled: false });

		expect(host.textContent).toContain('weder angehängt noch geöffnet');
		expect(host.textContent).toContain('Angebot.pdf');
		expect(host.querySelector('a, button, input:not([hidden])')).toBeNull();
	});

	it('does not tell a reader without files that they are switched off', async () => {
		const { host } = await render({
			attachments: [],
			attachmentsEnabled: false,
			level: 'read',
		});

		expect(host.textContent).not.toContain('gerade');
		expect(host.textContent).toContain('Keine Dateien.');
	});

	it('opens the choice of files with the button and takes the same file twice', async () => {
		const rendered = await render();
		const input = find(rendered.host, 'input[type="file"]');
		const clicked = vi.fn<() => void>();
		input.addEventListener('click', clicked);

		find(rendered.host, '#file-add').click();
		await choose(rendered, exampleFile('a.pdf'));
		await choose(rendered, exampleFile('a.pdf'));

		expect(clicked).toHaveBeenCalledOnce();
		expect(rendered.api.of('confirm')).toHaveLength(2);
	});

	it('shows the progress of two files and says when one has arrived', async () => {
		const rendered = await render({}, { hold: ['send'] });
		await choose(rendered, exampleFile('a.pdf'), exampleFile('b.pdf'));
		rendered.api.of('send')[0]?.progress(0.429);
		await rendered.fixture.whenStable();

		const shown = rows(rendered.host);

		expect(shown[0]).toMatch(/a\.pdf.*42 %/su);
		expect(shown[1]).toMatch(/b\.pdf.*0 %/su);

		rendered.api.of('send')[0]?.answer();
		await through(rendered.fixture);

		expect(rows(rendered.host)).toHaveLength(1);
		expect(find(rendered.host, '[role="status"]').textContent).toContain('„a.pdf“ ist hochgeladen');
	});

	it.each([
		{ file: exampleFile('Virus.exe'), reason: 'Dateityp' },
		{ file: exampleFile('Leer.pdf', 0), reason: 'leer' },
		{ file: exampleFile('Riesig.pdf', 26_214_401), reason: 'größer als 25' },
	])('names $file.name and why it is refused', async ({ file, reason }) => {
		const rendered = await render();
		await choose(rendered, file);

		const alert = find(rendered.host, '.upload [role="alert"]').textContent;

		expect(alert).toContain(`„${file.name}“`);
		expect(alert).toContain(reason);
		expect(rendered.host.querySelector('[data-retry]')).toBeNull();
		expect(rendered.api.calls).toStrictEqual([]);
	});

	it.each([
		{ changes: { archived: true }, reason: 'archiviert' },
		{ changes: { level: 'read' as const }, reason: 'Recht' },
		{ changes: { attachmentsEnabled: false }, reason: 'gerade nicht angehängt' },
	])('names files chosen after adding was switched off: $reason', async ({ changes, reason }) => {
		const rendered = await render();
		rendered.fixture.componentRef.setInput('task', withFiles([], changes));
		await rendered.fixture.whenStable();

		await choose(rendered, exampleFile('a.pdf'));

		expect(rows(rendered.host)[0]).toContain('„a.pdf“');
		expect(rows(rendered.host)[0]).toContain(reason);
		expect(rendered.host.querySelector('[data-retry]')).toBeNull();
		expect(rendered.api.calls).toStrictEqual([]);
	});

	it('drops the failed row when the task lists the file after all', async () => {
		const rendered = await render({}, { refuse: { confirm: 'request_failed' } });
		await choose(rendered, exampleFile('a.pdf'));

		expect(rows(rendered.host)).toHaveLength(1);

		find(rendered.host, '[data-retry]').focus();
		const listed = withFiles([QUOTE, exampleAttachment('file-1', 'a.pdf')]);
		rendered.fixture.componentRef.setInput('task', listed);
		await through(rendered.fixture);

		expect(rows(rendered.host)).toStrictEqual([]);
		expect(rendered.api.of('remove')).toStrictEqual([]);
		expect(find(rendered.host, '[role="status"]').textContent).toContain('„a.pdf“ ist hochgeladen');
		expect(document.activeElement?.id).toBe('file-add');
	});

	it('says that it is unclear, and dismisses the row without removing the file', async () => {
		const rendered = await render({}, { refuse: { confirm: 'request_failed' } });
		await choose(rendered, exampleFile('a.pdf'));

		expect(rows(rendered.host)[0]).toContain('Es ist unklar, ob die Datei angehängt ist.');

		find(rendered.host, '[data-cancel]').click();
		await through(rendered.fixture);

		expect(rows(rendered.host)).toStrictEqual([]);
		expect(rendered.api.of('remove')).toStrictEqual([]);
	});

	it('takes dropped files, and leaves everything else that is dragged alone', async () => {
		const { api, fixture, host } = await render();
		const section = find(host, 'section');
		const text = dragged('dragover', ['text/plain']);
		section.dispatchEvent(text);

		expect(text.defaultPrevented).toBe(false);

		const over = dragged('dragover', ['Files']);
		section.dispatchEvent(over);
		await fixture.whenStable();

		expect(over.defaultPrevented).toBe(true);
		expect(host.querySelector('.drop--over')).not.toBeNull();

		const drop = dragged('drop', ['Files'], [exampleFile('a.pdf')]);
		section.dispatchEvent(drop);
		await through(fixture);

		expect([drop.defaultPrevented, host.querySelector('.drop--over')]).toStrictEqual([true, null]);
		expect(api.of('confirm')).toHaveLength(1);
	});

	it('returns the focus to the add button after cancelling', async () => {
		const rendered = await render({}, { hold: ['send'] });
		await choose(rendered, exampleFile('a.pdf'));
		const cancel = find(rendered.host, '[data-cancel]');
		cancel.focus();

		cancel.click();
		await through(rendered.fixture);

		expect(document.activeElement?.id).toBe('file-add');
		expect(rows(rendered.host)).toStrictEqual([]);
		expect(find(rendered.host, '[role="status"]').textContent.trim()).toBe('');
	});

	it('returns the focus to the add button when the focused upload arrives', async () => {
		const rendered = await render({}, { hold: ['send'] });
		await choose(rendered, exampleFile('a.pdf'));
		find(rendered.host, '[data-cancel]').focus();

		rendered.api.of('send')[0]?.answer();
		await through(rendered.fixture);

		expect(document.activeElement?.id).toBe('file-add');
	});

	it('uploads a failed file again and keeps the focus in its row', async () => {
		const rendered = await render({}, { hold: ['send'] });
		await choose(rendered, exampleFile('a.pdf'));
		rendered.api.of('send')[0]?.answer('upload_failed');
		await through(rendered.fixture);

		expect(find(rendered.host, '.upload [role="alert"]').textContent).toContain('„a.pdf“');

		const retry = find(rendered.host, '[data-retry]');
		retry.focus();
		retry.click();
		await through(rendered.fixture);

		expect(rendered.api.of('send')).toHaveLength(2);
		expect(document.activeElement).toBe(rendered.host.querySelector('[data-cancel]'));
	});

	it('asks before deleting and then focuses the next file', async () => {
		const rendered = await render({}, { hold: ['remove'] });
		find(rendered.host, '[data-delete="a1"]').click();
		await rendered.fixture.whenStable();

		expect(find(rendered.host, 'dialog').textContent).toContain('„Angebot.pdf“ löschen?');
		expect(rendered.api.calls).toStrictEqual([]);

		await remove(rendered, 'a1');
		rendered.api.of('remove')[0]?.answer();
		await through(rendered.fixture);

		expect(rendered.api.of('remove').map(({ args }) => args)).toStrictEqual([['a1']]);
		expect(document.activeElement).toBe(rendered.host.querySelector('#file-a2 a'));
	});

	it('focuses the add button after the last file is deleted', async () => {
		const rendered = await render();

		await remove(rendered, 'a2');

		expect(document.activeElement?.id).toBe('file-add');
	});

	it('leaves the focus of a person who has gone on while a file is deleted', async () => {
		const rendered = await render({}, { hold: ['remove'] });
		await remove(rendered, 'a1');
		find(rendered.host, '#file-a2 a').focus();
		find(rendered.host, '#file-add').focus();

		rendered.api.of('remove')[0]?.answer();
		await through(rendered.fixture);

		expect(document.activeElement?.id).toBe('file-add');
	});

	it('says why a file was not deleted', async () => {
		const rendered = await render({}, { refuse: { remove: 'forbidden' } });

		await remove(rendered, 'a1');

		expect(find(rendered.host, '[role="alert"]').textContent).not.toBe('');
		expect(rendered.host.textContent).toContain('Angebot.pdf');
	});

	it('tells of a refused deletion after the task was closed', async () => {
		const rendered = await render({}, { hold: ['remove'] });
		await remove(rendered, 'a1');

		rendered.fixture.destroy();
		rendered.api.of('remove')[0]?.answer('forbidden');
		await settled();

		expect(
			TestBed.inject(LostSaves)
				.own()
				.map(({ code, name }) => [code, name]),
		).toStrictEqual([['forbidden', 'Dachrinne reinigen']]);
	});

	it('keeps Escape in the delete dialog away from the task', async () => {
		const { fixture, host } = await render();
		const reached = vi.fn<() => void>();
		document.body.addEventListener('keydown', reached, { once: true });
		onTestFinished(() => {
			document.body.removeEventListener('keydown', reached);
		});
		find(host, '[data-delete="a1"]').click();
		await fixture.whenStable();

		find(host, 'dialog').dispatchEvent(
			new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }),
		);

		expect(reached).not.toHaveBeenCalled();
	});

	it('goes on with the files of a task while another one is shown', async () => {
		const rendered = await render({}, { hold: ['send'] });
		await choose(rendered, exampleFile('a.pdf'), exampleFile('b.pdf'));

		const other = withFiles([], { id: TASKS.hedge, name: 'Hecke schneiden' });
		rendered.fixture.componentRef.setInput('task', other);
		await through(rendered.fixture);

		expect(rows(rendered.host)).toStrictEqual([]);

		rendered.api.of('send')[0]?.answer();
		rendered.api.of('send')[1]?.answer('upload_failed');
		await through(rendered.fixture);

		expect(rendered.api.of('confirm')).toHaveLength(1);
		expect(rows(rendered.host)).toStrictEqual([]);
		expect(
			TestBed.inject(LostSaves)
				.own()
				.map(({ name, text }) => [name, text]),
		).toStrictEqual([['Dachrinne reinigen', 'b.pdf']]);

		rendered.fixture.componentRef.setInput('task', withFiles([]));
		await through(rendered.fixture);

		expect(rows(rendered.host)[0]).toContain('„b.pdf“');
	});

	it('does not show another account the files of the one before', async () => {
		const rendered = await render({}, { hold: ['send'] });
		await choose(rendered, exampleFile('a.pdf'));
		const session: unknown = TestBed.inject(SessionStore);
		assert(session instanceof FakeSession);

		session.set(ADMIN_ME);
		await through(rendered.fixture);

		expect(rows(rendered.host)).toStrictEqual([]);
		expect(rendered.api.of('confirm')).toStrictEqual([]);
	});

	it('still shows what becomes of an upload when the right to write is taken away', async () => {
		const rendered = await render({}, { hold: ['send'] });
		await choose(rendered, exampleFile('a.pdf'));

		rendered.fixture.componentRef.setInput('task', withFiles([], { archived: true }));
		rendered.api.of('send')[0]?.answer('upload_failed');
		await through(rendered.fixture);

		expect(rows(rendered.host)[0]).toContain('„a.pdf“');
		expect(rendered.host.querySelector('[data-retry]')).toBeNull();

		find(rendered.host, '[data-cancel]').click();
		await through(rendered.fixture);

		expect(document.activeElement?.id).toBe('task-files-title');
	});
});
