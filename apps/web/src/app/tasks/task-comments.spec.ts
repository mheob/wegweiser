/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM and editor types are mutable */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Editor } from '@tiptap/core';
import { plainTextToRichText, type RichText, type TaskDetail } from '@wegweiser/shared';
import { assert, beforeEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession, provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { CommentDrafts } from '#/tasks/comment-drafts';
import { LostSaves } from '#/tasks/lost-saves';
import { TaskComments } from '#/tasks/task-comments';
import { TaskRouteState } from '#/tasks/task-route-state';
import { TaskSaves } from '#/tasks/task-saves';
import { exampleComment, exampleDetail } from '#/tasks/testing/example-task';
import { type FakeTasksApi, provideTasks, type TasksAnswers } from '#/tasks/testing/fake-tasks-api';

const OWN = exampleComment('c1', 'Erster');
const OTHERS = exampleComment('c2', 'Zweiter', {
	author: { active: false, id: 'bbbbbbbb-0000-4000-8000-000000000009', name: null },
	editedAt: '2027-01-09T10:00:00.000Z',
});

interface Rendered {
	readonly fixture: ComponentFixture<TaskComments>;
	readonly host: HTMLElement;
	readonly api: () => FakeTasksApi;
}

function text(value: string): RichText {
	const doc = plainTextToRichText(value);
	assert(doc);
	return doc;
}

function configure(answers: TasksAnswers): () => FakeTasksApi {
	let fake: FakeTasksApi | undefined;
	TestBed.configureTestingModule({
		providers: [
			provideProjects(),
			provideTasks(answers, (created) => {
				fake = created;
			}),
			provideFakeSession(BOARD_ME),
			provideRouter([]),
			TaskRouteState,
			TaskSaves,
		],
	});
	return () => {
		assert(fake);
		return fake;
	};
}

async function mount(
	task: TaskDetail,
): Promise<{ fixture: ComponentFixture<TaskComments>; host: HTMLElement }> {
	const fixture = TestBed.createComponent(TaskComments);
	fixture.componentRef.setInput('task', task);
	await fixture.whenStable();
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	document.body.append(host);
	onTestFinished(() => {
		fixture.destroy();
		host.remove();
	});
	return { fixture, host };
}

async function render(
	changes: Partial<TaskDetail> = {},
	answers: TasksAnswers = {},
): Promise<Rendered> {
	const api = configure(answers);
	const rendered = await mount(exampleDetail({ comments: [OWN, OTHERS], ...changes }));
	return { api, ...rendered };
}

function find(host: Element, selector: string): HTMLElement {
	const element = host.querySelector<HTMLElement>(selector);
	assert(element, selector);
	return element;
}

async function editorIn(host: HTMLElement, id: string): Promise<Editor> {
	return vi.waitFor(() => {
		const textbox = host.querySelector<HTMLElement & { editor?: Editor }>(`#${id} .ProseMirror`);
		assert(textbox?.editor);
		return textbox.editor;
	});
}

const written = (host: HTMLElement, id: string): string =>
	host.querySelector(`#${id} .ProseMirror`)?.textContent ?? '';

function write(editor: Editor, value: string): void {
	editor.commands.insertContent({ text: value, type: 'text' });
}

/**
 * @param id - The id of an element.
 * @returns Whether the focus is inside it.
 */
const focusedIn = (id: string): boolean =>
	document.querySelector(`#${id}`)?.contains(document.activeElement) === true;

const send = (host: HTMLElement): HTMLElement => find(host, '#comment-send');

async function openEdit(rendered: Rendered, value: string): Promise<void> {
	const { fixture, host } = rendered;
	find(host, '[data-edit="c1"]').click();
	await fixture.whenStable();
	write(await editorIn(host, 'comment-editor-c1'), value);
	await fixture.whenStable();
}

async function writeNew(rendered: Rendered, value: string): Promise<void> {
	write(await editorIn(rendered.host, 'comment-editor-new'), value);
	await rendered.fixture.whenStable();
}

function changeAccount(me: typeof BOARD_ME | null): void {
	const session: unknown = TestBed.inject(SessionStore);
	assert(session instanceof FakeSession);
	session.set(me);
}

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	this.open = false;
}

describe(TaskComments, () => {
	beforeEach(() => {
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
	});

	it('shows the comments oldest first with name, date, time and the mark of an edit', async () => {
		const { host } = await render();

		const items = [...host.querySelectorAll('li.comment')].map((item) => item.textContent);

		expect(find(host, 'h3').textContent).toContain('Kommentare');
		expect(items[0]).toMatch(/Erika Beispiel.*08\.01\.2027, \d{2}:\d{2}/su);
		expect(items[0]).toContain('Erster');
		expect(items[1]).toContain('Gelöschte Person');
		// Only the second one was changed.
		expect(items.map((item) => item.includes('bearbeitet'))).toStrictEqual([false, true]);
	});

	it.each([
		{ changes: { level: 'read' as const }, name: 'at read' },
		{ changes: { archived: true }, name: 'in an archived project' },
	])('offers nothing to write $name', async ({ changes }) => {
		const { host } = await render(changes);

		expect(host.querySelector('app-rich-text-editor')).toBeNull();
		expect(host.querySelector('button')).toBeNull();
		expect(host.textContent).toContain('Erster');
	});

	it.each([
		{ deletes: ['c1'], level: 'comment' as const },
		{ deletes: ['c1', 'c2'], level: 'manage' as const },
	])('offers at $level to delete $deletes', async ({ deletes, level }) => {
		const { host } = await render({ level });

		expect(
			[...host.querySelectorAll<HTMLElement>('[data-delete]')].map(
				(button) => button.dataset['delete'],
			),
		).toStrictEqual(deletes);
		expect([...host.querySelectorAll('[data-edit]')]).toHaveLength(1);
	});

	it('cannot send without text', async () => {
		const { api, host } = await render();

		expect(send(host).getAttribute('aria-disabled')).toBe('true');

		send(host).click();

		expect(api().calls).toStrictEqual([]);
	});

	it('empties the box when the comment is sent, also right after typing', async () => {
		const { api, fixture, host } = await render();
		const editor = await editorIn(host, 'comment-editor-new');

		// No change detection between typing and sending.
		write(editor, 'Neu');
		editor.view.dom.dispatchEvent(
			new KeyboardEvent('keydown', {
				bubbles: true,
				cancelable: true,
				ctrlKey: true,
				key: 'Enter',
			}),
		);
		await fixture.whenStable();

		await editorIn(host, 'comment-editor-new');

		expect(written(host, 'comment-editor-new')).toBe('');
		expect(api().calls.map(({ args, method }) => [method, args])).toStrictEqual([
			['addComment', [exampleDetail().id, text('Neu')]],
		]);
		expect(TestBed.inject(CommentDrafts).any()).toBe(false);
	});

	it('gives a refused comment back and says why', async () => {
		const { api, fixture, host } = await render({}, { hold: true });
		write(await editorIn(host, 'comment-editor-new'), 'Erstens');
		await fixture.whenStable();
		send(host).click();
		await fixture.whenStable();

		expect(written(host, 'comment-editor-new')).toBe('');

		write(await editorIn(host, 'comment-editor-new'), 'Zweitens');
		await fixture.whenStable();

		api().calls[0]?.answer('project_archived');

		await vi.waitFor(() => {
			expect(written(host, 'comment-editor-new')).toBe('ErstensZweitens');
		});

		expect(find(host, '[role="alert"]').textContent).toContain('archiviert');
	});

	it('keeps the focus in the new comment while its editor is replaced', async () => {
		const { api, fixture, host } = await render({}, { hold: true });
		const editor = await editorIn(host, 'comment-editor-new');
		write(editor, 'Neu');
		editor.view.focus();
		await fixture.whenStable();

		send(host).click();
		await vi.waitFor(() => {
			expect([written(host, 'comment-editor-new'), focusedIn('comment-editor-new')]).toStrictEqual([
				'',
				true,
			]);
		});
		api().calls[0]?.answer('request_failed');

		await vi.waitFor(() => {
			expect([written(host, 'comment-editor-new'), focusedIn('comment-editor-new')]).toStrictEqual([
				'Neu',
				true,
			]);
		});
	});

	it('refuses a text over the limits and keeps it', async () => {
		const { api, fixture, host } = await render();
		const long = 'a'.repeat(10_001);
		write(await editorIn(host, 'comment-editor-new'), long);
		await fixture.whenStable();

		send(host).click();
		await fixture.whenStable();

		expect(find(host, '[role="alert"]').textContent).toContain('zu lang');
		expect(written(host, 'comment-editor-new')).toBe(long);
		expect(api().calls).toStrictEqual([]);
	});

	it('keeps a half-written comment and an open edit through a reload of the task', async () => {
		const { fixture, host } = await render();
		write(await editorIn(host, 'comment-editor-new'), 'Halb');
		find(host, '[data-edit="c1"]').click();
		await fixture.whenStable();
		write(await editorIn(host, 'comment-editor-c1'), 'Mehr ');
		await fixture.whenStable();

		fixture.componentRef.setInput('task', exampleDetail({ comments: [{ ...OWN }, { ...OTHERS }] }));
		await fixture.whenStable();

		expect(written(host, 'comment-editor-new')).toBe('Halb');
		expect(written(host, 'comment-editor-c1')).toBe('Mehr Erster');
	});

	it('has the drafts again after the task was closed and opened', async () => {
		const { fixture, host } = await render();
		write(await editorIn(host, 'comment-editor-new'), 'Halb');
		find(host, '[data-edit="c1"]').click();
		await fixture.whenStable();
		write(await editorIn(host, 'comment-editor-c1'), 'Mehr ');
		await fixture.whenStable();
		fixture.destroy();

		const again = await mount(exampleDetail({ comments: [OWN, OTHERS] }));

		await editorIn(again.host, 'comment-editor-c1');
		await editorIn(again.host, 'comment-editor-new');

		expect(written(again.host, 'comment-editor-new')).toBe('Halb');
		expect(written(again.host, 'comment-editor-c1')).toBe('Mehr Erster');
	});

	it('saves an edit, shows it at once and returns the focus to its button', async () => {
		const { api, fixture, host } = await render();
		find(host, '[data-edit="c1"]').click();
		await fixture.whenStable();
		write(await editorIn(host, 'comment-editor-c1'), 'Neu ');
		await fixture.whenStable();

		find(host, '#comment-save-c1').click();

		await vi.waitFor(() => {
			expect(document.activeElement).toBe(host.querySelector('[data-edit="c1"]'));
		});

		expect(api().calls[0]?.method).toBe('updateComment');
		expect(api().calls[0]?.args).toStrictEqual(['c1', text('Neu Erster')]);
		expect(find(host, 'li.comment app-rich-text-view').textContent).toContain('Neu Erster');
	});

	it('keeps a refused edit open', async () => {
		const { fixture, host } = await render({}, { refuse: 'forbidden' });
		find(host, '[data-edit="c1"]').click();
		await fixture.whenStable();
		write(await editorIn(host, 'comment-editor-c1'), 'Neu ');
		await fixture.whenStable();

		find(host, '#comment-save-c1').click();
		await fixture.whenStable();

		expect(find(host, '[role="alert"]').textContent).not.toBe('');
		expect(written(host, 'comment-editor-c1')).toBe('Neu Erster');
	});

	it('asks before deleting and then focuses the heading', async () => {
		const { api, host, fixture } = await render();

		find(host, '[data-delete="c1"]').click();
		await fixture.whenStable();

		expect(find(host, 'dialog').hasAttribute('open')).toBe(true);
		expect(api().calls).toStrictEqual([]);

		find(host, '#comment-delete-confirm').click();

		await vi.waitFor(() => {
			expect(document.activeElement).toBe(host.querySelector('#task-comments-title'));
		});

		expect(api().calls[0]?.args).toStrictEqual(['c1']);
	});

	it('keeps Escape in the delete dialog away from the task', async () => {
		const { fixture, host } = await render();
		let reached = 0;
		document.body.addEventListener(
			'keydown',
			() => {
				reached += 1;
			},
			{ once: true },
		);
		find(host, '[data-delete="c1"]').click();
		await fixture.whenStable();

		find(host, 'dialog').dispatchEvent(
			new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }),
		);

		expect(reached).toBe(0);
	});

	it('says what was written where writing is no longer allowed', async () => {
		const { fixture, host } = await render();
		write(await editorIn(host, 'comment-editor-new'), 'Halb');
		await fixture.whenStable();

		fixture.componentRef.setInput('task', exampleDetail({ archived: true, comments: [OWN] }));
		await fixture.whenStable();

		expect(host.textContent).toContain('Deine Eingabe: Halb');
	});

	it('takes back a new comment that was not sent because the account changed', async () => {
		const rendered = await render({}, { hold: true });
		await openEdit(rendered, 'Neu ');
		find(rendered.host, '#comment-save-c1').click();
		await writeNew(rendered, 'Wartet');
		send(rendered.host).click();
		const drafts = TestBed.inject(CommentDrafts);
		const key = drafts.key(exampleDetail().id);

		changeAccount(null);
		// oxlint-disable-next-line unicorn/no-useless-undefined -- no refusal: the call succeeds
		rendered.api().calls[0]?.answer(undefined);

		await vi.waitFor(() => {
			expect(drafts.get(key)?.body).toStrictEqual(text('Wartet'));
		});

		expect(drafts.get(key)?.sending).toBeNull();
		expect(rendered.api().calls).toHaveLength(1);
	});

	it('takes back an edit that was not sent because the account changed', async () => {
		const rendered = await render({}, { hold: true });
		await writeNew(rendered, 'Zuerst');
		send(rendered.host).click();
		await openEdit(rendered, 'Neu ');
		find(rendered.host, '#comment-save-c1').click();
		const drafts = TestBed.inject(CommentDrafts);
		const key = drafts.key(exampleDetail().id, 'c1');

		changeAccount(null);
		// oxlint-disable-next-line unicorn/no-useless-undefined -- no refusal: the call succeeds
		rendered.api().calls[0]?.answer(undefined);

		await vi.waitFor(() => {
			expect(drafts.get(key)?.sending).toBeNull();
		});

		expect(drafts.get(key)?.body).toStrictEqual(text('Neu Erster'));
		expect(rendered.api().calls).toHaveLength(1);
	});

	it('opens a saved text again, and a newer one once it was changed elsewhere', async () => {
		const rendered = await render();
		const { fixture, host } = rendered;
		await openEdit(rendered, 'Neu ');
		find(host, '#comment-save-c1').click();
		await vi.waitFor(() => {
			expect(host.querySelector('[data-edit="c1"]')).not.toBeNull();
		});

		find(host, '[data-edit="c1"]').click();
		await fixture.whenStable();
		await editorIn(host, 'comment-editor-c1');

		expect(written(host, 'comment-editor-c1')).toBe('Neu Erster');

		find(host, '[data-cancel="c1"]').click();
		await fixture.whenStable();

		const newer = exampleComment('c1', 'Woanders', { editedAt: '2027-01-10T10:00:00.000Z' });
		fixture.componentRef.setInput('task', exampleDetail({ comments: [newer] }));
		await fixture.whenStable();
		find(host, '[data-edit="c1"]').click();
		await fixture.whenStable();
		await editorIn(host, 'comment-editor-c1');

		expect(written(host, 'comment-editor-c1')).toBe('Woanders');
	});

	it('does not keep an edit that changed nothing', async () => {
		const { fixture, host } = await render();
		find(host, '[data-edit="c1"]').click();
		await fixture.whenStable();

		fixture.destroy();

		const drafts = TestBed.inject(CommentDrafts);

		expect(drafts.editsOf(exampleDetail().id)).toStrictEqual([]);
	});

	it('hands on what was typed for a comment that was deleted elsewhere', async () => {
		const rendered = await render();
		await openEdit(rendered, 'Neu ');

		rendered.fixture.componentRef.setInput('task', exampleDetail({ comments: [OTHERS] }));
		await rendered.fixture.whenStable();

		expect(
			TestBed.inject(LostSaves)
				.own()
				.map((lost) => lost.text),
		).toStrictEqual(['Neu Erster']);
		expect(TestBed.inject(CommentDrafts).any()).toBe(false);
	});

	it('says nothing of an unchanged edit of a comment that was deleted elsewhere', async () => {
		const { fixture, host } = await render();
		find(host, '[data-edit="c1"]').click();
		await fixture.whenStable();
		const drafts = TestBed.inject(CommentDrafts);
		drafts.set(drafts.key(exampleDetail().id, 'c1'), text('Erster'));

		fixture.componentRef.setInput('task', exampleDetail({ comments: [OTHERS] }));
		await fixture.whenStable();

		expect(TestBed.inject(LostSaves).own()).toStrictEqual([]);
		expect(drafts.editsOf(exampleDetail().id)).toStrictEqual([]);
	});

	it('tells of a refusal that arrives after the task was closed, and keeps the text', async () => {
		const rendered = await render({}, { hold: true });
		await writeNew(rendered, 'Neu');
		send(rendered.host).click();
		await vi.waitFor(() => {
			expect(rendered.api().calls).toHaveLength(1);
		});
		const drafts = TestBed.inject(CommentDrafts);

		rendered.fixture.destroy();
		rendered.api().calls[0]?.answer('forbidden');

		await vi.waitFor(() => {
			expect(
				TestBed.inject(LostSaves)
					.own()
					.map((lost) => lost.text),
			).toStrictEqual(['Neu']);
		});

		const key = drafts.key(exampleDetail().id);

		expect(drafts.get(key)?.body).toStrictEqual(text('Neu'));
	});

	it('says why a comment was not deleted', async () => {
		const { fixture, host } = await render({}, { refuse: 'forbidden' });
		find(host, '[data-delete="c1"]').click();
		await fixture.whenStable();

		find(host, '#comment-delete-confirm').click();

		await vi.waitFor(() => {
			expect(host.querySelector('[role="alert"]')).not.toBeNull();
		});

		expect(host.textContent).toContain('Erster');
	});

	it('does not delete a comment twice while the first deletion is on its way', async () => {
		const { api, fixture, host } = await render({}, { hold: true });
		find(host, '[data-delete="c1"]').click();
		await fixture.whenStable();
		find(host, '#comment-delete-confirm').click();
		await fixture.whenStable();

		find(host, '[data-delete="c1"]').click();
		await fixture.whenStable();

		expect(host.querySelector('dialog')).toBeNull();
		expect(api().calls).toHaveLength(1);
	});

	it.each([
		{ changes: { archived: true }, name: 'an archived project' },
		{ changes: { level: 'read' as const }, name: 'the level read' },
	])('shows what was typed in $name and lets the page be left', async ({ changes }) => {
		const rendered = await render();
		await writeNew(rendered, 'Halb');
		await openEdit(rendered, 'Neu ');

		rendered.fixture.componentRef.setInput('task', exampleDetail({ comments: [OWN], ...changes }));
		await rendered.fixture.whenStable();

		expect(rendered.host.textContent).toContain('Deine Eingabe: Halb');
		expect(rendered.host.textContent).toContain('Deine Eingabe: Neu Erster');
		expect(TestBed.inject(CommentDrafts).any()).toBe(false);
	});
});
