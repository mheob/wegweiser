/* oxlint-disable typescript/prefer-readonly-parameter-types -- test doubles are mutable */
import { TestBed } from '@angular/core/testing';
import { MAX_ATTACHMENT_BYTES } from '@wegweiser/shared';
import { assert, describe, expect, it, vi } from 'vite-plus/test';

import { PendingWork } from '#/auth/pending-work';
import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession, provideFakeSession } from '#/auth/testing/fake-session-store';
import { AttachmentUploads } from '#/files/attachment-uploads';
import type { FileOwner } from '#/files/file-owner';
import { FileReloads } from '#/files/file-reloads';
import {
	type AttachmentAnswers,
	exampleFile,
	type FakeAttachmentsApi,
	provideAttachments,
} from '#/files/testing/fake-attachments-api';
import { ProjectsApi } from '#/projects/projects-api';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { LostSaves } from '#/tasks/lost-saves';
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

const ONE: FileOwner = { id: 'one', kind: 'task' };
const TWO: FileOwner = { id: 'two', kind: 'task' };
/** A date of the maintenance that has the id of the task. */
const DATE: FileOwner = { id: 'one', kind: 'maintenance' };
/** The task as a panel shows it. */
const TASK = { ...ONE, name: 'Dachrinne reinigen' };

describe(AttachmentUploads, () => {
	it('announces, sends and confirms a file, then forgets it', async () => {
		const { api, uploads } = create();
		const file = exampleFile('Angebot.pdf');

		uploads.add(ONE, [file]);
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
		expect(uploads.uploads(ONE)()).toStrictEqual([]);
	});

	it('sends two files at once, each with its own progress and end', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		uploads.add(ONE, [exampleFile('a.pdf'), exampleFile('b.pdf')]);
		await settled();
		const [first, second] = api.of('send');

		first.progress(0.25);
		second.progress(0.5);

		expect(
			uploads
				.uploads(ONE)()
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
				.uploads(ONE)()
				.map(({ name, problem, state }) => [name, problem, state]),
		).toStrictEqual([['a.pdf', 'upload_failed', 'failed']]);
	});

	it('names an owner that nothing has shown yet when its file fails', async () => {
		const { uploads } = create({ refuse: { send: 'upload_failed' } });

		uploads.introduce({ id: 'new', kind: 'confirmation', name: 'Kontrolle Aufzug 1' });
		uploads.add({ id: 'new', kind: 'confirmation' }, [exampleFile('Liste.jpg')]);
		await settled();

		expect(lost()).toStrictEqual(['Kontrolle Aufzug 1: Liste.jpg (upload_failed)']);
	});

	it.each([
		{ file: exampleFile('Virus.exe'), problem: 'type' },
		{ file: exampleFile('ohne-endung'), problem: 'type' },
		{ file: exampleFile('Leer.pdf', 0), problem: 'empty' },
		{ file: exampleFile('Riesig.pdf', MAX_ATTACHMENT_BYTES + 1), problem: 'tooLarge' },
	])('refuses $file.name as $problem without asking the API', async ({ file, problem }) => {
		const { api, uploads } = create();

		uploads.add(ONE, [file, exampleFile('Gut.pdf', MAX_ATTACHMENT_BYTES)]);
		await settled();

		expect(api.of('announce')).toHaveLength(1);
		expect(uploads.uploads(ONE)()).toMatchObject([
			{ name: file.name, problem, retryable: false, state: 'failed' },
		]);
	});

	it('shows and announces the name as the API keeps it', async () => {
		const { api, uploads } = create({ hold: ['announce'] });

		uploads.add(ONE, [exampleFile('Plan\u202E.pdf')]);
		await settled();

		expect(uploads.uploads(ONE)()[0]?.name).toBe('Plan.pdf');
		expect(api.of('announce')[0]?.args[1]).toMatchObject({ name: 'Plan.pdf' });
	});

	it('uploads a failed file again from the start', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();
		api.of('send')[0]?.progress(0.5);
		api.of('send')[0]?.answer('upload_failed');
		await settled();
		const [failed] = uploads.uploads(ONE)();

		uploads.retry(failed.id);
		uploads.retry(failed.id);
		await settled();

		expect(uploads.uploads(ONE)()).toMatchObject([
			{ id: failed.id, problem: null, progress: 0, state: 'sending' },
		]);
		expect(api.of('announce')).toHaveLength(2);
	});

	it.each(['announce', 'send', 'confirm'] as const)(
		'takes back what was announced when it is cancelled during %s',
		async (step) => {
			const { api, uploads } = create({ hold: [step] });
			uploads.add(ONE, [exampleFile('a.pdf')]);
			await settled();

			for (const { id } of uploads.uploads(ONE)()) uploads.cancel(id);

			expect(uploads.uploads(ONE)()).toStrictEqual([]);

			api.of(step)[0]?.answer();
			await settled();

			expect(api.of('remove').map(({ args }) => args)).toStrictEqual([['file-1']]);
			expect(uploads.uploads(ONE)()).toStrictEqual([]);
			expect(lost()).toStrictEqual([]);
		},
	);

	it('removes what a file left that did not arrive', async () => {
		const { api, uploads } = create({ refuse: { send: 'upload_failed' } });
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();

		expect(api.of('remove').map(({ args }) => args)).toStrictEqual([['file-1']]);
	});

	it('confirms again when the answer was lost, without a second file', async () => {
		const { api, uploads } = create({ hold: ['confirm'] });
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();
		api.of('confirm')[0]?.answer('request_failed');
		await settled();

		expect(uploads.uploads(ONE)()).toMatchObject([{ problem: 'unclear' }]);

		for (const { id } of uploads.uploads(ONE)()) uploads.retry(id);
		await settled();
		api.of('confirm')[1]?.answer();
		await settled();

		expect(uploads.uploads(ONE)()).toStrictEqual([]);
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
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();
		api.of('confirm')[0]?.answer('request_failed');
		await settled();
		for (const { id } of uploads.uploads(ONE)()) uploads.retry(id);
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
		expect(uploads.uploads(ONE)()).toStrictEqual([]);
	});

	it.each(['forbidden', 'project_archived', 'setup_required'] as const)(
		'keeps the file after %s, and does not start over',
		async (code) => {
			const { api, uploads } = create({ refuse: { confirm: code } });
			uploads.add(ONE, [exampleFile('a.pdf')]);
			await settled();
			for (const { id } of uploads.uploads(ONE)()) uploads.retry(id);
			await settled();

			expect(api.calls.map(({ method }) => method)).toStrictEqual([
				'announce',
				'send',
				'confirm',
				'confirm',
			]);
			expect(uploads.uploads(ONE)()).toMatchObject([{ problem: code }]);
		},
	);

	it.each([undefined, 'request_failed', 'not_found'] as const)(
		'leaves a listed file alone when its confirmation ends later with %s',
		async (code) => {
			const { api, uploads } = create({ hold: ['confirm'] });
			uploads.add(ONE, [exampleFile('a.pdf')]);
			await settled();

			uploads.arrive(ONE, ['file-1']);

			expect(uploads.uploads(ONE)()).toStrictEqual([]);

			api.of('confirm')[0]?.answer(code);
			await settled();

			expect(api.calls.map(({ method }) => method)).toStrictEqual(['announce', 'send', 'confirm']);
			expect(lost()).toStrictEqual([]);
		},
	);

	it('does not start over for another account', async () => {
		const { api, uploads } = create({ hold: ['confirm'] });
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();
		api.of('confirm')[0]?.answer('request_failed');
		await settled();
		for (const { id } of uploads.uploads(ONE)()) uploads.retry(id);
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
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();
		for (const { id } of uploads.uploads(ONE)()) uploads.cancel(id);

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
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();
		for (const { id } of uploads.uploads(ONE)()) uploads.cancel(id);

		api.of('confirm')[0]?.answer(confirm);
		await settled();

		expect(lost()).toStrictEqual([]);
	});

	it('never removes a file that may be attached when its failure is dismissed', async () => {
		const { api, uploads } = create({ refuse: { confirm: 'request_failed' } });
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();
		const reload = vi.spyOn(TestBed.inject(ProjectsApi), 'reload');

		for (const { id } of uploads.uploads(ONE)()) uploads.cancel(id);
		await settled();

		expect(uploads.uploads(ONE)()).toStrictEqual([]);
		expect(api.of('remove')).toStrictEqual([]);
		// So that the task lists the file, if it is attached.
		expect(reload).toHaveBeenCalledOnce();
	});

	it('says that it is unclear when the answer was lost after the task was closed', async () => {
		const { api, uploads } = create({ hold: ['confirm'] });
		const panel = {};
		uploads.open(panel, TASK);
		uploads.add(ONE, [exampleFile('a.pdf')]);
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
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();
		api.of('confirm')[0]?.answer('request_failed');
		await settled();
		for (const { id } of uploads.uploads(ONE)()) uploads.retry(id);
		await settled();
		api.of('confirm')[1]?.answer('project_archived');
		await settled();

		expect(uploads.uploads(ONE)()).toMatchObject([{ problem: 'unclear' }]);
	});

	it('says that it is unclear when the account changes during the confirmation', async () => {
		const { uploads } = create({ hold: ['confirm'] });
		uploads.open({}, TASK);
		uploads.add(ONE, [exampleFile('a.pdf')]);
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
		uploads.add(ONE, files);
		await settled();

		expect(
			uploads
				.uploads(ONE)()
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
		uploads.add(ONE, files);
		await settled();

		uploads.cancel(uploads.uploads(ONE)()[3].id);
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
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();
		uploads.close(panel);

		api.of('send')[0]?.answer('upload_failed');
		await settled();

		expect(asksBeforeLeaving()).toBe(true);
	});

	it('counts as pending work while it sends, for the sign-out', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		const pending = TestBed.inject(PendingWork);
		uploads.add(ONE, [exampleFile('a.pdf')]);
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
		uploads.add(ONE, [exampleFile('a.pdf')]);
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
		uploads.add(ONE, [exampleFile('a.pdf'), exampleFile('b.pdf')]);
		await settled();

		uploads.close(panel);
		api.of('send')[0]?.answer();
		api.of('send')[1]?.answer('upload_failed');
		await settled();

		expect(api.of('confirm').map(({ args }) => args)).toStrictEqual([['file-1']]);
		expect(lost()).toStrictEqual(['Dachrinne reinigen: b.pdf (upload_failed)']);
		expect(uploads.uploads(ONE)()).toMatchObject([{ name: 'b.pdf', state: 'failed' }]);
	});

	it('says nothing outside of a failure in an open task, also after another panel closed', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		const before = {};
		uploads.open(before, TASK);
		uploads.open({}, TASK);
		uploads.close(before);
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();

		api.of('send')[0]?.answer('upload_failed');
		await settled();

		expect(lost()).toStrictEqual([]);
	});

	it('forgets a file that was refused here once its task closes', () => {
		const { uploads } = create();
		const panel = {};
		uploads.open(panel, TASK);
		uploads.add(ONE, [exampleFile('Virus.exe')]);

		uploads.close(panel);

		expect(uploads.uploads(ONE)()).toStrictEqual([]);
	});

	it.each([null, ADMIN_ME])('stops for another account and tells the owner', async (next) => {
		const { api, uploads } = create({ hold: ['send'] });
		uploads.open({}, TASK);
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();

		changeAccount(next);
		await settled();

		expect([uploads.uploads(ONE)(), lost()]).toStrictEqual([[], []]);
		// Nothing goes out in the name of the other one.
		expect(api.calls.map(({ method }) => method)).toStrictEqual(['announce', 'send']);
		// Its owner has not seen it.
		expect(asksBeforeLeaving()).toBe(true);

		changeAccount(BOARD_ME);

		expect(lost()).toStrictEqual(['Dachrinne reinigen: a.pdf (unauthenticated)']);
		expect(uploads.uploads(ONE)()).toMatchObject([
			{ name: 'a.pdf', problem: 'unauthenticated', state: 'failed' },
		]);
	});

	it('hands on the files of a task that is gone and stops them', async () => {
		const { api, uploads } = create({ hold: ['send'] });
		uploads.open({}, TASK);
		uploads.add(ONE, [exampleFile('a.pdf'), exampleFile('b.pdf')]);
		uploads.add(TWO, [exampleFile('c.pdf')]);
		await settled();
		api.of('send')[0]?.answer('upload_failed');
		await settled();

		uploads.giveUp(ONE);
		await settled();

		expect(lost()).toStrictEqual([
			'Dachrinne reinigen: a.pdf (not_found)',
			'Dachrinne reinigen: b.pdf (not_found)',
		]);
		expect(uploads.uploads(ONE)()).toStrictEqual([]);
		expect(uploads.uploads(TWO)()).toHaveLength(1);
	});

	it('forgets the files of a task that was deleted here', async () => {
		const { uploads } = create({ hold: ['send'] });
		uploads.add(ONE, [exampleFile('a.pdf')]);
		await settled();

		uploads.discard(ONE);
		await settled();

		expect(uploads.uploads(ONE)()).toStrictEqual([]);
		expect(lost()).toStrictEqual([]);
		expect(asksBeforeLeaving()).toBe(false);
	});

	describe('beside an execution of the maintenance with the same id', () => {
		it('keeps the files of both apart', async () => {
			const { api, uploads } = create({ hold: ['confirm'] });
			uploads.add(ONE, [exampleFile('a.pdf')]);
			uploads.add(DATE, [exampleFile('b.pdf')]);
			await settled();
			const names = (owner: FileOwner): string[] =>
				uploads
					.uploads(owner)()
					.map(({ name }) => name);

			expect([names(ONE), names(DATE)]).toStrictEqual([['a.pdf'], ['b.pdf']]);
			expect(api.of('announce').map(({ owner }) => owner)).toStrictEqual([ONE, DATE]);
			expect(api.of('confirm').map(({ owner }) => owner)).toStrictEqual([ONE, DATE]);

			uploads.arrive(ONE, ['file-1', 'file-2']);

			expect([names(ONE), names(DATE)]).toStrictEqual([[], ['b.pdf']]);

			uploads.discard(ONE);
			uploads.giveUp(ONE);

			expect(names(DATE)).toStrictEqual(['b.pdf']);
		});

		it('tells of a failure of one while only the other is shown', async () => {
			const { uploads } = create({ refuse: { send: 'upload_failed' } });
			uploads.open({}, { ...DATE, name: 'Aufzug warten' });
			uploads.open({}, TASK);
			const closed = {};
			uploads.open(closed, { ...DATE, name: 'Aufzug warten' });
			uploads.close(closed);

			uploads.add(ONE, [exampleFile('a.pdf')]);
			uploads.add(DATE, [exampleFile('b.pdf')]);
			await settled();

			expect(lost()).toStrictEqual(['Aufzug warten: b.pdf (upload_failed)']);
		});

		// A date that was reopened or removed meanwhile answers 404 or 409.
		it.each(['not_found', 'maintenance_date_closed'] as const)(
			'loads only the maintenance again after %s',
			async (code) => {
				const { uploads } = create({ refuse: { announce: code } });
				const tasks = vi.spyOn(TestBed.inject(ProjectsApi), 'reload');
				const maintenance = vi.fn<() => void>();
				TestBed.inject(FileReloads).watchMaintenance(maintenance);

				uploads.add(DATE, [exampleFile('a.pdf')]);
				await settled();

				expect(uploads.uploads(DATE)()).toMatchObject([{ problem: code, state: 'failed' }]);
				expect(maintenance).toHaveBeenCalledOnce();
				expect(tasks).not.toHaveBeenCalled();
			},
		);

		it('says after the page was left that the execution was changed', async () => {
			const { uploads } = create({ refuse: { announce: 'maintenance_date_closed' } });

			uploads.add(DATE, [exampleFile('a.pdf')]);
			await settled();

			expect(TestBed.inject(LostSaves).own()).toMatchObject([
				{ reason: 'maintenance.files.changed', text: 'a.pdf', unclear: false },
			]);
		});

		it('does not speak of a task when it is unclear whether the file is there', async () => {
			const { uploads } = create({ refuse: { confirm: 'request_failed' } });

			uploads.add(DATE, [exampleFile('a.pdf')]);
			await settled();

			expect(TestBed.inject(LostSaves).own()).toMatchObject([
				{ reason: 'maintenance.files.unclear', unclear: true },
			]);
		});

		it('does not speak of a task when a cancelled file stays', async () => {
			const { api, uploads } = create({ hold: ['confirm'], refuse: { remove: 'request_failed' } });
			uploads.add(DATE, [exampleFile('a.pdf')]);
			await settled();
			for (const { id } of uploads.uploads(DATE)()) uploads.cancel(id);

			api.of('confirm')[0]?.answer();
			await settled();

			expect(api.of('remove').map(({ owner }) => owner)).toStrictEqual([DATE]);
			expect(TestBed.inject(LostSaves).own()).toMatchObject([
				{ reason: 'maintenance.files.notRemoved', unclear: true },
			]);
		});
	});
});
