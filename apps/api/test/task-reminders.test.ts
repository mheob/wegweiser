import { API_PATHS, createdResponseSchema, type NotificationMode } from '@wegweiser/shared';
import { asc, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import { setNotificationMode } from '#/db/notifications';
import { notifications, projects, sections, tasks, users } from '#/db/schema';
import { type JobResult, JobRunner } from '#/jobs/job-runner';
import type { OutgoingMail } from '#/mail/mail-sender';
import { NotificationDispatcher } from '#/notifications/notification-dispatcher';
import { taskDueSchema } from '#/notifications/notification-kinds';
import { TaskReminders } from '#/tasks/task-reminders';
import { captureLogs } from '#test/logs';
import { MemoryMailSender } from '#test/memory-mail-sender';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { type SignedIn, createUser, signedIn, write } from '#test/users';

// 07:00 in Berlin, in winter.
const MORNING = '2027-01-15T06:00:00Z';
const TODAY = '2027-01-15';
const TOMORROW = '2027-01-16';

interface Setup {
	readonly app: TestApp;
	/** The mails sent. */
	readonly sent: readonly OutgoingMail[];
	/** Signed in with level `write`; makes every change. */
	readonly actor: SignedIn;
	readonly admin: SignedIn;
	readonly id: string;
	readonly section: string;
	readonly setTime: (time: string) => void;
}

/**
 * @param setup - The app.
 * @param name - Who, on the board, at `<first name>@example.org`.
 * @returns Their id; their mails are off until `hear` says otherwise.
 */
async function addPerson(setup: Setup, name: string): Promise<string> {
	const email = `${name.split(' ')[0]}@example.org`;
	const { id } = await createUser(setup.app, { email, name, roles: ['board'] });
	await setNotificationMode(setup.app.get<Db>(DB), id, 'off');
	return id;
}

/**
 * @param setup - The app.
 * @param userId - The person.
 * @param mode - How they hear from now on.
 */
async function hear(setup: Setup, userId: string, mode: NotificationMode): Promise<void> {
	await setNotificationMode(setup.app.get<Db>(DB), userId, mode);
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

/** A task as the tests create it. */
interface NewTask {
	readonly name: string;
	readonly responsible: readonly string[];
	readonly due?: string;
	readonly parentId?: string;
}

/**
 * @param setup - The app.
 * @param task - The task.
 * @returns The new task's id.
 */
async function addTask(setup: Setup, task: NewTask): Promise<string> {
	const { due = TODAY, name, parentId, responsible } = task;
	const place = parentId === undefined ? { sectionId: setup.section } : { parentId };
	const res = await write(setup.app, setup.actor.cookie, [
		'post',
		`${API_PATHS.projects}/${setup.id}/tasks`,
	]).send({ name, ...place });

	expect(res.status).toBe(201);

	const { id } = createdResponseSchema.parse(res.body);
	await update(setup, id, {
		due,
		responsible: responsible.map((userId) => ({ id: userId, kind: 'person' })),
	});
	return id;
}

/**
 * @param setup - The app.
 * @returns Who has a reminder of what, `<person>: <task>, <date>`, sorted.
 */
async function reminded(setup: Setup): Promise<string[]> {
	const rows = await setup.app
		.get<Db>(DB)
		.select({ data: notifications.data, name: users.name })
		.from(notifications)
		.innerJoin(users, eq(users.id, notifications.recipientId))
		.where(eq(notifications.kind, 'task.due'));
	return rows
		.map(({ data, name }) => {
			const { due, name: task } = taskDueSchema.parse(data);
			return `${name}: ${task}, ${due}`;
		})
		.toSorted();
}

/**
 * @param setup - The app.
 * @param time - The time of the run.
 * @returns How the morning job ran.
 */
async function runMorning(setup: Setup, time = MORNING): Promise<JobResult> {
	setup.setTime(time);
	return setup.app.get(JobRunner).run('notifications-digest', 'internal');
}

/** A morning in one half of the year. */
interface Season {
	readonly due: string;
	/** The reminders the run at 05:00 UTC creates. */
	readonly early: number;
}

describe('the reminder on the due date', () => {
	let app: TestApp | undefined;

	async function start(): Promise<Setup> {
		const sender = new MemoryMailSender();
		const clock = { now: new Date('2027-01-14T18:00:00Z') };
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
			section,
			sent: sender.sent,
			setTime(time) {
				clock.now = new Date(time);
			},
		};
	}

	afterEach(async () => {
		vi.restoreAllMocks();
		await app?.close();
		app = undefined;
	});

	it('reminds the responsible people of open tasks and sub-tasks due today', async () => {
		const setup = await start();
		const max = await addPerson(setup, 'Max Muster');
		const erika = await addPerson(setup, 'Erika Beispiel');
		const roof = await addTask(setup, { name: 'Dach', responsible: [max, erika] });
		await addTask(setup, { name: 'Angebot', parentId: roof, responsible: [max] });
		const done = await addTask(setup, { name: 'Erledigt', responsible: [max] });
		await setup.app
			.get<Db>(DB)
			.update(tasks)
			.set({ completedAt: new Date() })
			.where(eq(tasks.id, done));
		await addTask(setup, { due: '2027-01-14', name: 'Gestern', responsible: [max] });
		await addTask(setup, { due: TOMORROW, name: 'Morgen', responsible: [max] });
		await addTask(setup, { name: 'Niemand', responsible: [] });

		await expect(runMorning(setup)).resolves.toMatchObject({
			counts: { reminders: 3 },
			status: 'succeeded',
		});
		await expect(reminded(setup)).resolves.toStrictEqual([
			`Erika Beispiel: Dach, ${TODAY}`,
			`Max Muster: Angebot, ${TODAY}`,
			`Max Muster: Dach, ${TODAY}`,
		]);
	});

	it('reminds of nothing in an archived project', async () => {
		const setup = await start();
		const max = await addPerson(setup, 'Max Muster');
		await addTask(setup, { name: 'Dach', responsible: [max] });
		await setup.app
			.get<Db>(DB)
			.update(projects)
			.set({ archivedAt: new Date() })
			.where(eq(projects.id, setup.id));

		await expect(runMorning(setup)).resolves.toMatchObject({ counts: { reminders: 0 } });
	});

	it('reminds once per person, task and date', async () => {
		const setup = await start();
		const max = await addPerson(setup, 'Max Muster');
		const erika = await addPerson(setup, 'Erika Beispiel');
		const roof = await addTask(setup, { name: 'Dach', responsible: [max] });
		await runMorning(setup);

		await expect(runMorning(setup, '2027-01-15T07:00:00Z')).resolves.toMatchObject({
			counts: { reminders: 0 },
		});

		// Somebody who joins the task in between has not heard yet.
		await update(setup, roof, {
			responsible: [max, erika].map((id) => ({ id, kind: 'person' })),
		});

		await expect(runMorning(setup, '2027-01-15T08:00:00Z')).resolves.toMatchObject({
			counts: { reminders: 1 },
		});

		await update(setup, roof, { due: TOMORROW });

		await expect(runMorning(setup, '2027-01-16T06:00:00Z')).resolves.toMatchObject({
			counts: { reminders: 2 },
		});
		await expect(reminded(setup)).resolves.toStrictEqual([
			`Erika Beispiel: Dach, ${TODAY}`,
			`Erika Beispiel: Dach, ${TOMORROW}`,
			`Max Muster: Dach, ${TODAY}`,
			`Max Muster: Dach, ${TOMORROW}`,
		]);
	});

	it.each([
		{ due: TODAY, early: 0, season: 'winter' },
		{ due: '2027-07-15', early: 1, season: 'summer' },
	])('starts at 07:00 in Berlin in $season', async ({ due, early }: Season) => {
		const [atFive, atSix] = [`${due}T05:00:00Z`, `${due}T06:00:00Z`];
		const setup = await start();
		const max = await addPerson(setup, 'Max Muster');
		await addTask(setup, { due, name: 'Dach', responsible: [max] });

		await expect(runMorning(setup, atFive)).resolves.toMatchObject({
			counts: { reminders: early },
		});
		await expect(runMorning(setup, atSix)).resolves.toMatchObject({
			counts: { reminders: 1 - early },
		});
	});

	it('is in the digest of the same morning, or goes out at once', async () => {
		const setup = await start();
		const max = await addPerson(setup, 'Max Muster');
		const erika = await addPerson(setup, 'Erika Beispiel');
		await addTask(setup, { name: 'Dach', responsible: [max, erika] });
		await hear(setup, max, 'daily');
		await hear(setup, erika, 'immediate');

		await expect(runMorning(setup)).resolves.toMatchObject({
			counts: { failed: 0, reminders: 2, sent: 1, skipped: 0 },
		});
		expect(setup.sent.map(({ kind, to }) => `${to}: ${kind}`).toSorted()).toStrictEqual([
			'erika@example.org: notification',
			'max@example.org: digest',
		]);
		expect(setup.sent.map(({ text }) => text).join('\n')).toContain('„Dach“ ist am 15.01.2027');
	});

	it('still sends the digest when the reminders fail', async () => {
		const setup = await start();
		const max = await addPerson(setup, 'Max Muster');
		await hear(setup, max, 'daily');
		await addTask(setup, { due: TOMORROW, name: 'Dach', responsible: [max] });
		vi.spyOn(setup.app.get(TaskReminders), 'create').mockRejectedValueOnce(
			new TypeError('max@example.org'),
		);
		const logs = captureLogs();

		await expect(runMorning(setup)).resolves.toMatchObject({ status: 'failed' });
		expect(setup.sent).toMatchObject([{ kind: 'digest', to: 'max@example.org' }]);
		expect(logs()).toContain('TypeError');
		expect(logs()).not.toContain('max@example.org');
	});

	it('logs why the reminders failed when the digest fails too', async () => {
		const setup = await start();
		vi.spyOn(setup.app.get(TaskReminders), 'create').mockRejectedValueOnce(new RangeError('x'));
		vi.spyOn(setup.app.get(NotificationDispatcher), 'digest').mockRejectedValueOnce(
			new TypeError('y'),
		);
		const logs = captureLogs();

		await expect(runMorning(setup)).resolves.toMatchObject({ status: 'failed' });
		expect(logs()).toContain('Creating the reminders failed: RangeError');
		expect(logs()).toContain('Job notifications-digest failed: TypeError');
	});
});
