/* oxlint-disable typescript/prefer-readonly-parameter-types -- test doubles are mutable */
import { TestBed } from '@angular/core/testing';
import { MAX_ATTACHMENT_BYTES } from '@wegweiser/shared';
import { assert, describe, expect, it, vi } from 'vite-plus/test';

import { PendingWork } from '#/auth/pending-work';
import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession, provideFakeSession } from '#/auth/testing/fake-session-store';
import { ProjectsApi } from '#/projects/projects-api';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { AttachmentUploads } from '#/tasks/attachment-uploads';
import { LostSaves } from '#/tasks/lost-saves';
import {
	type AttachmentAnswers,
	exampleFile,
	type FakeAttachmentsApi,
	provideAttachments,
} from '#/tasks/testing/fake-attachments-api';
import { settled } from '#/tasks/testing/settled';

interface Created {
	readonly api: FakeAttachmentsApi;
	readonly uploads: AttachmentUploads;
}

function create(answers: AttachmentAnswers = {}): Created {
	let api: FakeAttachmentsApi | undefined;
	TestBed.configureTestingModule({
		providers: [
			provideFakeSession(BOARD_ME),
			provideProjects(),
			provideAttachments(answers, (fake) => {
				api = fake;
			}),
		],
	});
	const uploads = TestBed.inject(AttachmentUploads);
	assert(api);
	return { api, uploads };
}

function changeAccount(me: typeof BOARD_ME | null): void {
	const session: unknown = TestBed.inject(SessionStore);
	assert(session instanceof FakeSession);
	session.set(me);
	TestBed.tick();
}

const lost = (): string[] =>
	TestBed.inject(LostSaves)
		.own()
		.map(({ code, name, text }) => `${name}: ${text} (${code})`);

function asksBeforeLeaving(): boolean {
	const event = new Event('beforeunload', { cancelable: true });
	globalThis.dispatchEvent(event);
	return event.defaultPrevented;
}

/** The task as a panel shows it. */
const TASK = { id: 'one', name: 'Dachrinne reinigen' };

describe(AttachmentUploads, () => {
	it('announces, sends and confirms a file, then forgets it', async () => {
		const { api, uploads } = create();
		const file = exampleFile('Angebot.pdf');

		uploads.add('one', [file]);
		await settled();

		expect(api.calls.map(({ args, method }) => [method, args[0]])).toStrictEqual([
			['announce', 'one'],
			['send', { headers: {}, url: '/api/uploads/file-1' }],
			['confirm', 'file-1'],
		]);
		expect(api.of('announce')[0]?.args[1]).toStrictEqual({
			name: 'Angebot.pdf',
			size: 2048,
			type: '',
		});
		expect(api.of('send')[0]?.args[1]).toBe(file);
		expect(uploads.uploads('one')()).toStrictEqual([]);
	});

	it('sends two files at once, each with its own progress and end', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		uploads.add('one', [exampleFile('a.pdf'), exampleFile('b.pdf')]);
		await settled();
		const [first, second] = api.of('send');

		first.progress(0.25);
		second.progress(0.5);

		expect(
			uploads
				.uploads('one')()
				.map(({ name, progress, state }) => [name, progress, state]),
		).toStrictEqual([
			['a.pdf', 0.25, 'sending'],
			['b.pdf', 0.5, 'sending'],
		]);

		second.answer();
		first.answer('upload_failed');
		await settled();

		expect(
			uploads
				.uploads('one')()
				.map(({ name, problem, state }) => [name, problem, state]),
		).toStrictEqual([['a.pdf', 'upload_failed', 'failed']]);
	});

	it.each([
		{ file: exampleFile('Virus.exe'), problem: 'type' },
		{ file: exampleFile('ohne-endung'), problem: 'type' },
		{ file: exampleFile('Leer.pdf', 0), problem: 'empty' },
		{ file: exampleFile('Riesig.pdf', MAX_ATTACHMENT_BYTES + 1), problem: 'tooLarge' },
	])('refuses $file.name as $problem without asking the API', async ({ file, problem }) => {
		const { api, uploads } = create();

		uploads.add('one', [file, exampleFile('Gut.pdf', MAX_ATTACHMENT_BYTES)]);
		await settled();

		expect(api.of('announce')).toHaveLength(1);
		expect(uploads.uploads('one')()).toMatchObject([
			{ name: file.name, problem, retryable: false, state: 'failed' },
		]);
	});

	it('shows and announces the name as the API keeps it', async () => {
		const { api, uploads } = create({ hold: ['announce'] });

		uploads.add('one', [exampleFile('Plan\u202E.pdf')]);
		await settled();

		expect(uploads.uploads('one')()[0]?.name).toBe('Plan.pdf');
		expect(api.of('announce')[0]?.args[1]).toMatchObject({ name: 'Plan.pdf' });
	});

	it('uploads a failed file again from the start', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();
		api.of('send')[0]?.progress(0.5);
		api.of('send')[0]?.answer('upload_failed');
		await settled();
		const [failed] = uploads.uploads('one')();

		uploads.retry(failed.id);
		uploads.retry(failed.id);
		await settled();

		expect(uploads.uploads('one')()).toMatchObject([
			{ id: failed.id, problem: null, progress: 0, state: 'sending' },
		]);
		expect(api.of('announce')).toHaveLength(2);
	});

	it.each(['announce', 'send', 'confirm'] as const)(
		'takes back what was announced when it is cancelled during %s',
		async (step) => {
			const { api, uploads } = create({ hold: [step] });
			uploads.add('one', [exampleFile('a.pdf')]);
			await settled();

			for (const { id } of uploads.uploads('one')()) uploads.cancel(id);

			expect(uploads.uploads('one')()).toStrictEqual([]);

			api.of(step)[0]?.answer();
			await settled();

			expect(api.of('remove').map(({ args }) => args)).toStrictEqual([['file-1']]);
			expect(uploads.uploads('one')()).toStrictEqual([]);
			expect(lost()).toStrictEqual([]);
		},
	);

	it('removes what a file left that did not arrive', async () => {
		const { api, uploads } = create({ refuse: { send: 'upload_failed' } });
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();

		expect(api.of('remove').map(({ args }) => args)).toStrictEqual([['file-1']]);
	});

	it('confirms again when the answer was lost, without a second file', async () => {
		const { api, uploads } = create({ hold: ['confirm'] });
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();
		api.of('confirm')[0]?.answer('request_failed');
		await settled();

		expect(uploads.uploads('one')()).toMatchObject([{ problem: 'unclear' }]);

		for (const { id } of uploads.uploads('one')()) uploads.retry(id);
		await settled();
		api.of('confirm')[1]?.answer();
		await settled();

		expect(uploads.uploads('one')()).toStrictEqual([]);
		expect(api.calls.map(({ method }) => method)).toStrictEqual([
			'announce',
			'send',
			'confirm',
			'confirm',
		]);
		expect(api.of('confirm').map(({ args }) => args)).toStrictEqual([['file-1'], ['file-1']]);
	});

	it('starts over when the second confirmation is refused', async () => {
		const { api, uploads } = create({ hold: ['confirm'] });
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();
		api.of('confirm')[0]?.answer('request_failed');
		await settled();
		for (const { id } of uploads.uploads('one')()) uploads.retry(id);
		await settled();

		api.of('confirm')[1]?.answer('not_found');
		await settled();
		api.of('confirm')[2]?.answer();
		await settled();

		expect(api.of('confirm').map(({ args }) => args)).toStrictEqual([
			['file-1'],
			['file-1'],
			['file-2'],
		]);
		expect(uploads.uploads('one')()).toStrictEqual([]);
	});

	it.each(['forbidden', 'project_archived', 'setup_required'] as const)(
		'keeps the file after %s, and does not start over',
		async (code) => {
			const { api, uploads } = create({ refuse: { confirm: code } });
			uploads.add('one', [exampleFile('a.pdf')]);
			await settled();
			for (const { id } of uploads.uploads('one')()) uploads.retry(id);
			await settled();

			expect(api.calls.map(({ method }) => method)).toStrictEqual([
				'announce',
				'send',
				'confirm',
				'confirm',
			]);
			expect(uploads.uploads('one')()).toMatchObject([{ problem: code }]);
		},
	);

	it.each([undefined, 'request_failed', 'not_found'] as const)(
		'leaves a listed file alone when its confirmation ends later with %s',
		async (code) => {
			const { api, uploads } = create({ hold: ['confirm'] });
			uploads.add('one', [exampleFile('a.pdf')]);
			await settled();

			uploads.arrive('one', ['file-1']);

			expect(uploads.uploads('one')()).toStrictEqual([]);

			api.of('confirm')[0]?.answer(code);
			await settled();

			expect(api.calls.map(({ method }) => method)).toStrictEqual(['announce', 'send', 'confirm']);
			expect(lost()).toStrictEqual([]);
		},
	);

	it('does not start over for another account', async () => {
		const { api, uploads } = create({ hold: ['confirm'] });
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();
		api.of('confirm')[0]?.answer('request_failed');
		await settled();
		for (const { id } of uploads.uploads('one')()) uploads.retry(id);
		await settled();

		changeAccount(ADMIN_ME);
		api.of('confirm')[1]?.answer('not_found');
		await settled();

		expect(api.of('announce')).toHaveLength(1);
	});

	it('tells when a file that was cancelled while it was confirmed stays', async () => {
		const { api, uploads } = create({
			hold: ['confirm'],
			refuse: { remove: 'request_failed' },
		});
		uploads.open({}, TASK);
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();
		for (const { id } of uploads.uploads('one')()) uploads.cancel(id);

		api.of('confirm')[0]?.answer();
		await settled();

		expect(TestBed.inject(LostSaves).own()).toMatchObject([
			{ reason: 'tasks.attachments.notRemoved', text: 'a.pdf', unclear: true },
		]);
	});

	it.each([
		{ confirm: 'upload_failed' as const, name: 'was refused', remove: 'request_failed' as const },
		{ confirm: undefined, name: 'is gone already', remove: 'not_found' as const },
	])('says nothing when a cancelled file $name', async ({ confirm, remove }) => {
		const { api, uploads } = create({
			hold: ['confirm'],
			refuse: { remove },
		});
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();
		for (const { id } of uploads.uploads('one')()) uploads.cancel(id);

		api.of('confirm')[0]?.answer(confirm);
		await settled();

		expect(lost()).toStrictEqual([]);
	});

	it('never removes a file that may be attached when its failure is dismissed', async () => {
		const { api, uploads } = create({ refuse: { confirm: 'request_failed' } });
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();
		const reload = vi.spyOn(TestBed.inject(ProjectsApi), 'reload');

		for (const { id } of uploads.uploads('one')()) uploads.cancel(id);
		await settled();

		expect(uploads.uploads('one')()).toStrictEqual([]);
		expect(api.of('remove')).toStrictEqual([]);
		// So that the task lists the file, if it is attached.
		expect(reload).toHaveBeenCalledOnce();
	});

	it('says that it is unclear when the answer was lost after the task was closed', async () => {
		const { api, uploads } = create({ hold: ['confirm'] });
		const panel = {};
		uploads.open(panel, TASK);
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();
		uploads.close(panel);

		api.of('confirm')[0]?.answer('request_failed');
		await settled();

		expect(TestBed.inject(LostSaves).own()).toMatchObject([
			{ reason: 'tasks.attachments.unclear', text: 'a.pdf', unclear: true },
		]);
	});

	it('stays unclear when the second confirmation is refused', async () => {
		const { api, uploads } = create({ hold: ['confirm'] });
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();
		api.of('confirm')[0]?.answer('request_failed');
		await settled();
		for (const { id } of uploads.uploads('one')()) uploads.retry(id);
		await settled();
		api.of('confirm')[1]?.answer('project_archived');
		await settled();

		expect(uploads.uploads('one')()).toMatchObject([{ problem: 'unclear' }]);
	});

	it('says that it is unclear when the account changes during the confirmation', async () => {
		const { uploads } = create({ hold: ['confirm'] });
		uploads.open({}, TASK);
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();

		changeAccount(null);
		changeAccount(BOARD_ME);

		expect(TestBed.inject(LostSaves).own()).toMatchObject([
			{ reason: 'tasks.attachments.unclear', text: 'a.pdf', unclear: true },
		]);
	});

	it('sends three files at a time, and the next one when one ends', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		const files = ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf'].map((name) => exampleFile(name));
		uploads.add('one', files);
		await settled();

		expect(
			uploads
				.uploads('one')()
				.map(({ state }) => state),
		).toStrictEqual(files.map(() => 'sending'));
		// An address is good for an hour only: none is asked for before its turn.
		expect(api.of('announce')).toHaveLength(3);

		api.of('send')[1]?.answer('upload_failed');
		await settled();

		expect(api.of('send').map(({ args }) => args[1])).toStrictEqual(files.slice(0, 4));
	});

	it('never sends a file that was cancelled while it waited', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		const files = ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf'].map((name) => exampleFile(name));
		uploads.add('one', files);
		await settled();

		uploads.cancel(uploads.uploads('one')()[3].id);
		api.of('send')[0]?.answer();
		await settled();

		expect(api.of('send').map(({ args }) => args[1])).toStrictEqual([
			...files.slice(0, 3),
			files[4],
		]);
	});

	it('asks before the tab is closed when a file failed after its task was closed', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		const panel = {};
		uploads.open(panel, TASK);
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();
		uploads.close(panel);

		api.of('send')[0]?.answer('upload_failed');
		await settled();

		expect(asksBeforeLeaving()).toBe(true);
	});

	it('counts as pending work while it sends, for the sign-out', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		const pending = TestBed.inject(PendingWork);
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();

		expect(pending.any()).toBe(true);

		api.of('send')[0]?.answer();
		await settled();

		expect(pending.any()).toBe(false);
	});

	it('asks before the page is left only while something is sending', async () => {
		const { api, uploads } = create({ hold: ['send'] });

		expect(asksBeforeLeaving()).toBe(false);

		uploads.open({}, TASK);
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();

		expect(asksBeforeLeaving()).toBe(true);

		api.of('send')[0]?.answer('upload_failed');
		await settled();

		expect(asksBeforeLeaving()).toBe(false);
	});

	it('goes on after the task was closed, and tells of a failure', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		const panel = {};
		uploads.open(panel, TASK);
		uploads.add('one', [exampleFile('a.pdf'), exampleFile('b.pdf')]);
		await settled();

		uploads.close(panel);
		api.of('send')[0]?.answer();
		api.of('send')[1]?.answer('upload_failed');
		await settled();

		expect(api.of('confirm').map(({ args }) => args)).toStrictEqual([['file-1']]);
		expect(lost()).toStrictEqual(['Dachrinne reinigen: b.pdf (upload_failed)']);
		expect(uploads.uploads('one')()).toMatchObject([{ name: 'b.pdf', state: 'failed' }]);
	});

	it('says nothing outside of a failure in an open task, also after another panel closed', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		const before = {};
		uploads.open(before, TASK);
		uploads.open({}, TASK);
		uploads.close(before);
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();

		api.of('send')[0]?.answer('upload_failed');
		await settled();

		expect(lost()).toStrictEqual([]);
	});

	it('forgets a file that was refused here once its task closes', () => {
		const { uploads } = create();
		const panel = {};
		uploads.open(panel, TASK);
		uploads.add('one', [exampleFile('Virus.exe')]);

		uploads.close(panel);

		expect(uploads.uploads('one')()).toStrictEqual([]);
	});

	it.each([null, ADMIN_ME])('stops for another account and tells the owner', async (next) => {
		const { api, uploads } = create({ hold: ['send'] });
		uploads.open({}, TASK);
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();

		changeAccount(next);
		await settled();

		expect([uploads.uploads('one')(), lost()]).toStrictEqual([[], []]);
		// Nothing goes out in the name of the other one.
		expect(api.calls.map(({ method }) => method)).toStrictEqual(['announce', 'send']);
		// Its owner has not seen it.
		expect(asksBeforeLeaving()).toBe(true);

		changeAccount(BOARD_ME);

		expect(lost()).toStrictEqual(['Dachrinne reinigen: a.pdf (unauthenticated)']);
		expect(uploads.uploads('one')()).toMatchObject([
			{ name: 'a.pdf', problem: 'unauthenticated', state: 'failed' },
		]);
	});

	it('hands on the files of a task that is gone and stops them', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		uploads.open({}, TASK);
		uploads.add('one', [exampleFile('a.pdf'), exampleFile('b.pdf')]);
		uploads.add('two', [exampleFile('c.pdf')]);
		await settled();
		api.of('send')[0]?.answer('upload_failed');
		await settled();

		uploads.giveUp('one');
		await settled();

		expect(lost()).toStrictEqual([
			'Dachrinne reinigen: a.pdf (not_found)',
			'Dachrinne reinigen: b.pdf (not_found)',
		]);
		expect(uploads.uploads('one')()).toStrictEqual([]);
		expect(uploads.uploads('two')()).toHaveLength(1);
	});

	it('forgets the files of a task that was deleted here', async () => {
		const { uploads } = create({ hold: ['send'] });
		uploads.add('one', [exampleFile('a.pdf')]);
		await settled();

		uploads.discard('one');
		await settled();

		expect(uploads.uploads('one')()).toStrictEqual([]);
		expect(lost()).toStrictEqual([]);
		expect(asksBeforeLeaving()).toBe(false);
	});
});
