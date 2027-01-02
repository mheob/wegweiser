import { setTimeout as sleep } from 'node:timers/promises';

import {
	API_PATHS,
	createdResponseSchema,
	type NotificationMode,
	type RichText,
	type Role,
} from '@wegweiser/shared';
import { asc, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { pendingOf } from '#/db/notification-delivery';
import { notify, setNotificationMode } from '#/db/notifications';
import { notifications, projects, sections, tasks, userRoles, users } from '#/db/schema';
import type { OutgoingMail } from '#/mail/mail-sender';
import { NotificationDispatcher } from '#/notifications/notification-dispatcher';
import * as relevance from '#/notifications/notification-relevance';
import { captureLogs } from '#test/logs';
import { MemoryMailSender } from '#test/memory-mail-sender';
import { storedDeliveries } from '#test/notifications';
import { createProject } from '#test/projects';
import { createTestApp, TEST_CONFIG, type TestApp } from '#test/test-app';
import { type SignedIn, createUser, signedIn, write } from '#test/users';

const EVENING = '2027-01-14T18:00:00Z';
const NEXT_MORNING = '2027-01-15T06:00:00Z';
const DUE = '2027-01-15';
const SLOW_MS = 1500;

interface Setup {
	readonly app: TestApp;
	/** The mails sent. */
	readonly sent: readonly OutgoingMail[];
	/** Signed in with level `write`; makes every change. */
	readonly actor: SignedIn;
	readonly admin: SignedIn;
	readonly id: string;
	readonly section: string;
	/** The time of the app's `CLOCK`. */
	readonly now: () => Date;
	readonly setTime: (time: string) => void;
}

/** A person as the tests create them. */
interface Person {
	readonly name: string;
	readonly roles?: readonly Role[];
	readonly mode?: NotificationMode;
}

/**
 * @param setup - The app.
 * @param person - Who.
 * @returns Their id; they hear at once unless said otherwise, at `<first name>@example.org`.
 */
async function addPerson(setup: Setup, person: Person): Promise<string> {
	const { mode = 'immediate', name, roles = ['board'] } = person;
	const email = `${name.split(' ')[0]}@example.org`;
	const { id } = await createUser(setup.app, { email, name, roles });
	await setNotificationMode(setup.app.get<Db>(DB), id, mode);
	return id;
}

/**
 * @param setup - The app.
 * @param name - The name.
 * @param parentId - The parent of a sub-task.
 * @returns The new task's id.
 */
async function addTask(setup: Setup, name: string, parentId?: string): Promise<string> {
	const place = parentId === undefined ? { sectionId: setup.section } : { parentId };
	const res = await write(setup.app, setup.actor.cookie, [
		'post',
		`${API_PATHS.projects}/${setup.id}/tasks`,
	]).send({ name, ...place });

	expect(res.status).toBe(201);

	return createdResponseSchema.parse(res.body).id;
}

/**
 * @param setup - The app.
 * @param taskId - A task.
 * @param body - The changes.
 */
async function update(setup: Setup, taskId: string, body: object): Promise<void> {
	const res = await write(setup.app, setup.actor.cookie, [
		'patch',
		`${API_PATHS.tasks}/${taskId}`,
	]).send(body);

	expect(res.status).toBe(204);
}

const person = (id: string): object => ({ id, kind: 'person' });
const role = (name: Role): object => ({ kind: 'role', role: name });

/**
 * @param setup - The app.
 * @returns The addresses of the mails sent, sorted.
 */
function addressees(setup: Setup): string[] {
	return setup.sent.map((mail) => mail.to).toSorted();
}

/**
 * @param setup - The app.
 * @returns Who has a notification, by name, sorted, one entry each.
 */
async function notified(setup: Setup): Promise<string[]> {
	const rows = await setup.app
		.get<Db>(DB)
		.select({ name: users.name })
		.from(notifications)
		.innerJoin(users, eq(users.id, notifications.recipientId));
	return rows.map((row) => row.name).toSorted();
}

/**
 * Tells a person about a task without sending anything, as an earlier request left it.
 *
 * @param setup - The app.
 * @param recipientId - Who.
 * @param taskId - The task.
 * @param due - For a `task.due` reminder, the date; else it is `task.assigned`.
 * @returns The notification ids.
 */
// oxlint-disable-next-line max-params -- who, which task, and which kind
async function waiting(
	setup: Setup,
	recipientId: string,
	taskId: string,
	due?: string,
): Promise<string[]> {
	const input = {
		actorId: null,
		now: setup.now(),
		recipients: [recipientId],
		subject: { id: taskId, type: 'task' },
	};
	const db = setup.app.get<Db>(DB);
	return due === undefined
		? notify(db, { ...input, data: { name: 'Dach', taskId }, kind: 'task.assigned' })
		: notify(db, { ...input, data: { due, name: 'Dach', taskId }, kind: 'task.due' });
}

/**
 * @param text - What it says.
 * @returns It as formatted text.
 */
function richText(text: string): RichText {
	return { content: [{ content: [{ text, type: 'text' }], type: 'paragraph' }], type: 'doc' };
}

/**
 * @param setup - The app.
 * @param name - The name; the person hears at once, at `<first name>@example.org`.
 * @param roles - The roles.
 * @returns The person, signed in.
 */
async function member(
	setup: Setup,
	name: string,
	roles: readonly Role[] = ['property_management'],
): Promise<SignedIn> {
	const email = `${name.split(' ')[0]}@example.org`;
	const found = await signedIn(setup.app, { email, name, roles });
	await setNotificationMode(setup.app.get<Db>(DB), found.id, 'immediate');
	return found;
}

/**
 * @param setup - The app.
 * @param taskId - The task.
 * @param as - Who writes.
 * @returns The new comment's id.
 */
async function comment(setup: Setup, taskId: string, as: SignedIn = setup.actor): Promise<string> {
	const res = await write(setup.app, as.cookie, [
		'post',
		`${API_PATHS.tasks}/${taskId}/comments`,
	]).send({ body: richText('Geheimer Kommentar') });

	expect(res.status).toBe(201);

	return createdResponseSchema.parse(res.body).id;
}

/**
 * @param setup - The app.
 * @returns Who was told of a comment, by name, sorted, one entry each.
 */
async function toldOfComments(setup: Setup): Promise<string[]> {
	const rows = await setup.app
		.get<Db>(DB)
		.select({ name: users.name })
		.from(notifications)
		.innerJoin(users, eq(users.id, notifications.recipientId))
		.where(eq(notifications.kind, 'task.commented'));
	return rows.map((row) => row.name).toSorted();
}

/**
 * @param setup - The app.
 * @returns The mails about comments.
 */
function commentMails(setup: Setup): OutgoingMail[] {
	return setup.sent.filter((mail) => mail.subject.startsWith('Neuer Kommentar'));
}

/** What a change applies to. */
interface Affected {
	readonly setup: Setup;
	readonly taskId: string;
	readonly recipientId: string;
}

/**
 * @param setup - The app.
 * @returns Its database.
 */
function dbOf(setup: Setup): Db {
	return setup.app.get<Db>(DB);
}

/** What can happen between a notification and its mail, and makes it pointless. */
/* oxlint-disable jsdoc/require-param, jsdoc/require-returns -- the entries of a table, named in it */
const CHANGES: readonly (readonly [string, (at: Affected) => Promise<unknown>])[] = [
	[
		'the recipient lost access',
		async ({ recipientId, setup }) =>
			dbOf(setup).delete(userRoles).where(eq(userRoles.userId, recipientId)),
	],
	[
		'the recipient is no longer responsible',
		async ({ setup, taskId }) => update(setup, taskId, { responsible: [] }),
	],
	[
		'the task is done',
		async ({ setup, taskId }) =>
			dbOf(setup).update(tasks).set({ completedAt: new Date() }).where(eq(tasks.id, taskId)),
	],
	[
		'the task is deleted',
		async ({ setup, taskId }) => dbOf(setup).delete(tasks).where(eq(tasks.id, taskId)),
	],
	[
		'the project is archived',
		async ({ setup }) =>
			dbOf(setup).update(projects).set({ archivedAt: new Date() }).where(eq(projects.id, setup.id)),
	],
];
/* oxlint-enable jsdoc/require-param, jsdoc/require-returns */

/** The changes that matter to a comment, with how many mails still go out. */
const COMMENT_CHANGES = CHANGES.filter(([name]) => !name.includes('responsible')).map(
	// A done task can still be talked about.
	([name, happen]) => [name, name === 'the task is done' ? 1 : 0, happen] as const,
);

/**
 * @param setup - The app.
 * @returns Max, who is responsible for the new task "Dach", and the task; nothing is sent yet.
 */
async function assigned(setup: Setup): Promise<{ max: string; taskId: string }> {
	const max = await addPerson(setup, { mode: 'daily', name: 'Max Muster' });
	const taskId = await addTask(setup, 'Dach');
	await update(setup, taskId, { responsible: [person(max)] });
	return { max, taskId };
}

/**
 * @param setup - The app.
 * @returns What the digest of the next morning did.
 */
async function digest(setup: Setup): Promise<unknown> {
	setup.setTime(NEXT_MORNING);
	return setup.app.get(NotificationDispatcher).digest();
}

describe('notifications about tasks', () => {
	let app: TestApp | undefined;

	async function start(): Promise<Setup> {
		const sender = new MemoryMailSender();
		const clock = { now: new Date(EVENING) };
		app = await createTestApp({ clock: { now: () => clock.now }, mailSender: sender });
		const admin = await signedIn(app, { name: 'Alma Admin' });
		const actor = await signedIn(app, { name: 'Hans Verwalter', roles: ['property_management'] });
		const id = await createProject(app, admin.cookie, 'Dachsanierung');
		const [{ section }] = await app
			.get<Db>(DB)
			.select({ section: sections.id })
			.from(sections)
			.where(eq(sections.projectId, id))
			.orderBy(asc(sections.position))
			.limit(1);
		return {
			actor,
			admin,
			app,
			id,
			now: () => clock.now,
			section,
			sent: sender.sent,
			setTime(time) {
				clock.now = new Date(time);
			},
		};
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
		vi.restoreAllMocks();
	});

	it('tells a newly responsible person, with the task name and its link only', async () => {
		const setup = await start();
		const max = await addPerson(setup, { name: 'Max Muster' });
		const taskId = await addTask(setup, 'Dach prüfen');
		await update(setup, taskId, {
			description: {
				content: [{ content: [{ text: 'Geheime Notiz', type: 'text' }], type: 'paragraph' }],
				type: 'doc',
			},
		});
		await update(setup, taskId, { responsible: [person(max)] });

		expect(addressees(setup)).toStrictEqual(['max@example.org']);

		const [{ subject, text }] = setup.sent;

		expect(subject).toBe('Du bist verantwortlich: Dach prüfen');
		expect(text).toContain(
			`Du bist jetzt für die Aufgabe „Dach prüfen“ verantwortlich.\n${TEST_CONFIG.appOrigin}/aufgaben/${taskId}`,
		);
		expect(text).not.toContain('Geheime Notiz');
		expect(text).not.toContain('Dachsanierung');
	});

	it('names the task as renamed in the same change', async () => {
		const setup = await start();
		const max = await addPerson(setup, { name: 'Max Muster' });
		const taskId = await addTask(setup, 'Alt');
		await update(setup, taskId, { name: 'Neu', responsible: [person(max)] });

		expect(setup.sent.map((mail) => mail.subject)).toStrictEqual(['Du bist verantwortlich: Neu']);
	});

	it('tells only those who were not responsible before, and not the actor', async () => {
		const setup = await start();
		const max = await addPerson(setup, { name: 'Max Muster' });
		const erika = await addPerson(setup, { name: 'Erika Beispiel' });
		await addPerson(setup, { name: 'Paula Probe', roles: ['house_staff'] });
		const taskId = await addTask(setup, 'Dach');

		// The role brings Max and Erika; Paula has no access; Hans acts.
		await update(setup, taskId, {
			responsible: [person(setup.actor.id), person(max), role('house_staff')],
		});

		await expect(notified(setup)).resolves.toStrictEqual(['Max Muster']);

		await update(setup, taskId, {
			responsible: [person(max), role('board'), role('property_management')],
		});

		// Max was responsible in person already; Alma the admin has no role of these.
		await expect(notified(setup)).resolves.toStrictEqual(['Erika Beispiel', 'Max Muster']);

		// From the role to the persons and back: responsible before, so nothing new.
		await update(setup, taskId, { responsible: [person(max), person(erika)] });
		await update(setup, taskId, { responsible: [role('board')] });

		await expect(notified(setup)).resolves.toStrictEqual(['Erika Beispiel', 'Max Muster']);
	});

	it('tells the people of the copies, one mail for one person', async () => {
		const setup = await start();
		const taskId = await addTask(setup, 'Dach');
		const sub = await addTask(setup, 'Angebot holen', taskId);
		const max = await addPerson(setup, { mode: 'off', name: 'Max Muster' });
		await update(setup, taskId, { responsible: [person(max)] });
		await update(setup, sub, { responsible: [person(max)] });
		await setNotificationMode(setup.app.get<Db>(DB), max, 'immediate');

		const res = await write(setup.app, setup.actor.cookie, [
			'post',
			`${API_PATHS.tasks}/${taskId}/duplicate`,
		]).send({ sectionId: setup.section });
		const copy = createdResponseSchema.parse(res.body).id;

		expect(addressees(setup)).toStrictEqual(['max@example.org']);

		const [{ text }] = setup.sent;

		expect(text).toContain('„Dach“');
		expect(text).toContain('„Angebot holen“');
		expect(text).toContain(`/aufgaben/${copy}`);
		// The copies are linked, never the originals.
		expect(text).not.toMatch(new RegExp(`/aufgaben/(${taskId}|${sub})`, 'u'));
	});

	it('sends nothing to someone who switched mails off', async () => {
		const setup = await start();
		const max = await addPerson(setup, { mode: 'off', name: 'Max Muster' });
		const taskId = await addTask(setup, 'Dach');
		await update(setup, taskId, { responsible: [person(max)] });

		expect(setup.sent).toStrictEqual([]);
		await expect(storedDeliveries(setup.app)).resolves.toMatchObject([{ status: 'skipped' }]);
	});

	it('tells responsible, involved and those who commented before, each once', async () => {
		const setup = await start();
		const max = await member(setup, 'Max Muster', ['board']);
		await member(setup, 'Erika Beispiel', ['board']);
		const ida = await member(setup, 'Ida Idee');
		const carl = await member(setup, 'Carl Klee');
		await member(setup, 'Nora Niemand');
		const taskId = await addTask(setup, 'Dach');
		// Max by person, role, involvement and comment; Erika by role; the author by involvement.
		await update(setup, taskId, {
			involved: [max.id, ida.id, setup.actor.id],
			responsible: [person(max.id), role('board')],
		});
		await comment(setup, taskId, carl);
		await comment(setup, taskId, max);
		await dbOf(setup).delete(notifications);

		await comment(setup, taskId);

		await expect(toldOfComments(setup)).resolves.toStrictEqual([
			'Carl Klee',
			'Erika Beispiel',
			'Ida Idee',
			'Max Muster',
		]);
	});

	it('mails the task name and link of a comment, never its text', async () => {
		const setup = await start();
		const max = await member(setup, 'Max Muster');
		const taskId = await addTask(setup, 'Dach');
		await update(setup, taskId, { involved: [max.id] });

		await comment(setup, taskId);

		expect(addressees(setup)).toStrictEqual(['max@example.org']);

		const [{ subject, text }] = setup.sent;

		expect(subject).toBe('Neuer Kommentar: Dach');
		expect(text).toContain(
			`Zur Aufgabe „Dach“ gibt es einen neuen Kommentar.\n${TEST_CONFIG.appOrigin}/aufgaben/${taskId}`,
		);
		expect(text).not.toContain('Geheimer Kommentar');
		expect(text).not.toContain('Dachsanierung');
	});

	it('tells nobody who has no access or is deactivated of a comment', async () => {
		const setup = await start();
		const max = await member(setup, 'Max Muster');
		const erika = await member(setup, 'Erika Beispiel');
		const taskId = await addTask(setup, 'Dach');
		await update(setup, taskId, { involved: [max.id, erika.id] });
		await comment(setup, taskId, max);
		await comment(setup, taskId, erika);
		await dbOf(setup).delete(notifications);
		await dbOf(setup).delete(userRoles).where(eq(userRoles.userId, max.id));
		await dbOf(setup)
			.update(users)
			.set({ deactivatedAt: new Date() })
			.where(eq(users.id, erika.id));

		await comment(setup, taskId);

		await expect(toldOfComments(setup)).resolves.toStrictEqual([]);
	});

	it('tells nobody of an edited or deleted comment, and forgets a deleted commenter', async () => {
		const setup = await start();
		const max = await member(setup, 'Max Muster');
		const taskId = await addTask(setup, 'Dach');
		const own = await comment(setup, taskId, max);
		const actors = await comment(setup, taskId);
		await dbOf(setup).delete(notifications);

		const edited = await write(setup.app, setup.actor.cookie, [
			'patch',
			`${API_PATHS.comments}/${actors}`,
		]).send({ body: richText('Anders') });
		const deleted = await write(setup.app, max.cookie, [
			'delete',
			`${API_PATHS.comments}/${own}`,
		]).send({});

		expect([edited.status, deleted.status]).toStrictEqual([204, 204]);
		await expect(toldOfComments(setup)).resolves.toStrictEqual([]);

		await comment(setup, taskId);

		await expect(toldOfComments(setup)).resolves.toStrictEqual([]);
	});

	it.each(COMMENT_CHANGES)(
		'keeps a comment mail only while task, project and access last: %s',
		async (_name, mails, happen) => {
			const setup = await start();
			const max = await addPerson(setup, { name: 'Max Muster' });
			const taskId = await addTask(setup, 'Dach');
			const ids = await notify(dbOf(setup), {
				actorId: null,
				data: { name: 'Dach', taskId },
				kind: 'task.commented',
				now: setup.now(),
				recipients: [max],
				subject: { id: taskId, type: 'task' },
			});
			await happen({ recipientId: max, setup, taskId });

			await setup.app.get(NotificationDispatcher).sendNow(ids);

			expect(commentMails(setup)).toHaveLength(mails);
			await expect(pendingOf(dbOf(setup), ids)).resolves.toStrictEqual([]);
		},
	);

	it('writes the daily summary with a task that still counts', async () => {
		const setup = await start();
		await assigned(setup);

		await expect(digest(setup)).resolves.toStrictEqual({ failed: 0, sent: 1, skipped: 0 });
	});

	describe.each(CHANGES)('when %s', (_name, happen) => {
		it('skips the mail that would go out at once', async () => {
			const setup = await start();
			const { max, taskId } = await assigned(setup);
			await setNotificationMode(setup.app.get<Db>(DB), max, 'immediate');
			const ids = await waiting(setup, max, taskId);
			await happen({ recipientId: max, setup, taskId });

			await setup.app.get(NotificationDispatcher).sendNow(ids);

			expect(setup.sent).toStrictEqual([]);

			const skipped = await pendingOf(setup.app.get<Db>(DB), ids);

			expect(skipped).toStrictEqual([]);
		});

		it('leaves it out of the digest', async () => {
			const setup = await start();
			const { max, taskId } = await assigned(setup);
			await happen({ recipientId: max, setup, taskId });

			await expect(digest(setup)).resolves.toStrictEqual({ failed: 0, sent: 0, skipped: 1 });
			expect(setup.sent).toStrictEqual([]);
			await expect(storedDeliveries(setup.app)).resolves.toMatchObject([{ status: 'skipped' }]);
		});
	});

	it('counts a role as being responsible', async () => {
		const setup = await start();
		const max = await addPerson(setup, { name: 'Max Muster' });
		const taskId = await addTask(setup, 'Dach');
		await update(setup, taskId, { responsible: [role('board')] });

		expect(addressees(setup)).toStrictEqual(['max@example.org']);
		await expect(storedDeliveries(setup.app)).resolves.toMatchObject([{ status: 'sent' }]);
		await expect(
			relevance.irrelevantDeliveries(
				setup.app.get<Db>(DB),
				[{ data: { name: 'Dach', taskId }, id: 'a', kind: 'task.assigned', recipientId: max }],
				new Date(),
			),
		).resolves.toStrictEqual(new Set());
	});

	it('reminds of a due date, with the date and the link', async () => {
		const setup = await start();
		const { max, taskId } = await assigned(setup);
		await setNotificationMode(setup.app.get<Db>(DB), max, 'immediate');
		await update(setup, taskId, { due: DUE });
		const ids = await waiting(setup, max, taskId, DUE);
		await setup.app.get(NotificationDispatcher).sendNow(ids);

		const [{ subject, text }] = setup.sent;

		expect(subject).toBe('Aufgabe fällig: Dach');
		expect(text).toContain(
			`Die Aufgabe „Dach“ ist am 15.01.2027 fällig.\n${TEST_CONFIG.appOrigin}/aufgaben/${taskId}`,
		);
	});

	it('drops a reminder when the task got another due date', async () => {
		const setup = await start();
		const { max, taskId } = await assigned(setup);
		await setNotificationMode(setup.app.get<Db>(DB), max, 'immediate');
		await update(setup, taskId, { due: DUE });
		const moved = await waiting(setup, max, taskId, DUE);
		await update(setup, taskId, { due: '2027-02-01' });
		await setup.app.get(NotificationDispatcher).sendNow(moved);

		expect(setup.sent).toStrictEqual([]);
		await expect(pendingOf(setup.app.get<Db>(DB), moved)).resolves.toStrictEqual([]);
	});

	it('marks nothing as skipped and does not throw when the check fails', async () => {
		const setup = await start();
		const { max, taskId } = await assigned(setup);
		await setNotificationMode(setup.app.get<Db>(DB), max, 'immediate');
		const ids = await waiting(setup, max, taskId);
		vi.spyOn(relevance, 'irrelevantDeliveries').mockRejectedValue(new Error('down'));
		captureLogs();

		await expect(setup.app.get(NotificationDispatcher).sendNow(ids)).resolves.toBeUndefined();
		expect(setup.sent).toStrictEqual([]);
		await expect(pendingOf(setup.app.get<Db>(DB), ids)).resolves.toHaveLength(1);
	});

	it('stops waiting for a slow check when the budget ends and leaves the mail pending', async () => {
		const setup = await start();
		const { max, taskId } = await assigned(setup);
		await setNotificationMode(setup.app.get<Db>(DB), max, 'immediate');
		const ids = await waiting(setup, max, taskId);
		const pending = await pendingOf(dbOf(setup), ids);
		// Answers long after the budget of the tests (200 ms), and then calls every mail irrelevant.
		const check = sleep(SLOW_MS, new Set(pending.map(({ id }) => id)));
		vi.spyOn(relevance, 'irrelevantDeliveries').mockReturnValue(check);
		captureLogs();
		const before = performance.now();

		await expect(setup.app.get(NotificationDispatcher).sendNow(ids)).resolves.toBeUndefined();
		expect(performance.now() - before).toBeLessThan(SLOW_MS);

		await check;

		expect(setup.sent).toStrictEqual([]);
		await expect(pendingOf(dbOf(setup), ids)).resolves.toHaveLength(1);
	});

	it('judges tasks of several projects in one check', async () => {
		const setup = await start();
		const { max, taskId } = await assigned(setup);
		const other = await createProject(setup.app, setup.admin.cookie, 'Garten');
		const [{ section }] = await dbOf(setup)
			.select({ section: sections.id })
			.from(sections)
			.where(eq(sections.projectId, other))
			.limit(1);
		const elsewhere = await addTask({ ...setup, id: other, section }, 'Hecke');
		await update(setup, elsewhere, { responsible: [role('board')] });
		const unassigned = await addTask(setup, 'Keller');
		const deliveries = [taskId, elsewhere, unassigned].map((id) => ({
			data: { name: 'x', taskId: id },
			id,
			kind: 'task.assigned' as const,
			recipientId: max,
		}));

		await expect(
			relevance.irrelevantDeliveries(dbOf(setup), deliveries, new Date()),
		).resolves.toStrictEqual(new Set([unassigned]));
	});

	it('gives the digest of the day back when the check fails', async () => {
		const setup = await start();
		await assigned(setup);
		const spy = vi
			.spyOn(relevance, 'irrelevantDeliveries')
			.mockRejectedValueOnce(new Error('down'));

		await expect(digest(setup)).rejects.toThrow('down');
		await expect(digest(setup)).resolves.toStrictEqual({ failed: 0, sent: 1, skipped: 0 });
		expect(spy).toHaveBeenCalledTimes(2);
	});
});
