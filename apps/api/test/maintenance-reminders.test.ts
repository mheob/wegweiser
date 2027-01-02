/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers and rows are mutable types */
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { createMaintenanceRemindersRepository } from '#/db/maintenance-reminders-repository';
import { setNotificationMode } from '#/db/notifications';
import { maintenanceReminders, notifications, userRoles, users } from '#/db/schema';
import { type JobResult, JobRunner } from '#/jobs/job-runner';
import type { OutgoingMail } from '#/mail/mail-sender';
import { MaintenanceReminders } from '#/maintenance/maintenance-reminders';
import { NotificationDispatcher } from '#/notifications/notification-dispatcher';
import { maintenanceReminderSchema } from '#/notifications/notification-kinds';
import { irrelevantDeliveries } from '#/notifications/notification-relevance';
import { TaskReminders } from '#/tasks/task-reminders';
import { countQueries } from '#test/count-queries';
import { captureLogs } from '#test/logs';
import {
	type Changes,
	type Setup,
	change,
	create,
	fieldsOf,
	read,
	send,
	setOpenDate,
	startMaintenance,
} from '#test/maintenance';
import { EXECUTION } from '#test/maintenance-dates';
import { createWeekly } from '#test/maintenance-weeks';
import { MemoryMailSender } from '#test/memory-mail-sender';
import { storedDeliveries } from '#test/notifications';
import { createUser } from '#test/users';

// The day after the due date of the entries, 07:00 in Berlin in summer.
const MORNING = '2027-04-01T05:00:00Z';
const LATER = '2027-04-01T06:00:00Z';
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

/**
 * @param current - The app.
 * @param time - The time of the run.
 * @returns How the morning job ran.
 */
async function runMorning(current: Setup, time = MORNING): Promise<JobResult> {
	current.setTime(time);
	return current.app.get(JobRunner).run('notifications-digest', 'internal');
}

/**
 * @param current - The app.
 * @param time - The time of the run, which sends nothing.
 * @returns How many notifications it created.
 */
async function createAt(current: Setup, time = MORNING): Promise<number> {
	current.setTime(time);
	const ids = await current.app.get(MaintenanceReminders).create(new Date(time));
	return ids.length;
}

/**
 * @param current - The app.
 * @returns Who was reminded of what, `<person>: <kind> <entry>`, sorted.
 */
async function reminded(current: Setup): Promise<string[]> {
	const rows = await current.db
		.select({ data: notifications.data, kind: notifications.kind, name: users.name })
		.from(notifications)
		.innerJoin(users, eq(users.id, notifications.recipientId));
	return rows
		.map(({ data, kind, name }) => `${name}: ${kind} ${maintenanceReminderSchema.parse(data).name}`)
		.toSorted();
}

/**
 * @param current - The app.
 * @param name - A new board member.
 * @returns Their id.
 */
async function addMember(current: Setup, name: string): Promise<string> {
	const email = `${name.split(' ')[0]}@example.org`;
	const { id } = await createUser(current.app, { email, name });
	return id;
}

describe('the reminders of the maintenance', () => {
	let setup: Setup | undefined;

	async function start(): Promise<
		Setup & { readonly mail: MemoryMailSender; readonly sent: readonly OutgoingMail[] }
	> {
		const mail = new MemoryMailSender();
		setup = await startMaintenance({}, mail);
		return { ...setup, mail, sent: mail.sent };
	}

	afterEach(async () => {
		vi.restoreAllMocks();
		await setup?.app.close();
		setup = undefined;
	});

	it('tell the responsible people, and the whole board without one', async () => {
		const current = await start();
		const max = await addMember(current, 'Max Muster');
		await createUser(current.app, { name: 'Hans Verwalter', roles: ['property_management'] });
		await createUser(current.app, { name: 'Alma Admin', roles: ['admin'] });
		await createUser(current.app, { deactivated: true, name: 'Otto Früher' });
		await create(current, { name: 'Aufzug', responsibleIds: [max] });
		await create(current, { name: 'Dach' });

		await expect(createAt(current)).resolves.toBe(3);
		await expect(reminded(current)).resolves.toStrictEqual([
			'Erika Beispiel: maintenance.overdue Dach',
			'Max Muster: maintenance.overdue Aufzug',
			'Max Muster: maintenance.overdue Dach',
		]);
	});

	it('tell the board when nobody responsible is active any more', async () => {
		const current = await start();
		const max = await addMember(current, 'Max Muster');
		await create(current, { name: 'Aufzug', responsibleIds: [max] });
		await current.db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, max));
		await createAt(current);

		await expect(reminded(current)).resolves.toStrictEqual([
			'Erika Beispiel: maintenance.overdue Aufzug',
		]);
	});

	it('wait while nobody is on the board', async () => {
		const current = await start();
		await create(current);
		await current.db.delete(userRoles);

		await expect(createAt(current)).resolves.toBe(0);
		await expect(current.db.$count(maintenanceReminders)).resolves.toBe(0);
	});

	it('start at 07:00 in Berlin', async () => {
		const current = await start();
		await create(current);

		await expect(createAt(current, '2027-04-01T04:59:00Z')).resolves.toBe(0);
		await expect(createAt(current)).resolves.toBe(1);
	});

	it('wait while mail is off, and go out once it is on', async () => {
		const current = await start();
		await create(current);
		current.mail.enabled = false;

		await expect(runMorning(current)).resolves.toMatchObject({ counts: { reminders: 0 } });
		await expect(current.db.$count(maintenanceReminders)).resolves.toBe(0);
		await expect(current.db.$count(notifications)).resolves.toBe(0);

		current.mail.enabled = true;

		await expect(runMorning(current, '2027-04-02T05:00:00Z')).resolves.toMatchObject({
			counts: { reminders: 1, sent: 1 },
		});
	});

	it('are created once, also after their notifications were deleted', async () => {
		const current = await start();
		await create(current);

		await expect(runMorning(current)).resolves.toMatchObject({
			counts: { reminders: 1, sent: 1 },
			status: 'succeeded',
		});
		await expect(runMorning(current, LATER)).resolves.toMatchObject({ counts: { reminders: 0 } });

		await current.db.delete(notifications);

		await expect(createAt(current, '2027-04-02T05:00:00Z')).resolves.toBe(0);
		expect(current.sent).toHaveLength(1);
	});

	it('are created once by two runs at the same time', async () => {
		const current = await start();
		await create(current);
		const counts = await Promise.all([createAt(current), createAt(current)]);

		expect(counts.toSorted((a, b) => a - b)).toStrictEqual([0, 1]);
	});

	it('are created again for a moved due date', async () => {
		const current = await start();
		const id = await create(current);
		await createAt(current);
		const { dates, revision } = await read(current, id);
		await change(current, ['put', `/dates/${dates[0].id}/due`], { due: '2027-04-10', revision });

		await expect(createAt(current, '2027-04-10T05:00:00Z')).resolves.toBe(1);
		await expect(reminded(current)).resolves.toStrictEqual([
			'Erika Beispiel: maintenance.appointment Sichtprüfung Gelände',
			'Erika Beispiel: maintenance.overdue Sichtprüfung Gelände',
		]);
		await expect(createAt(current, '2027-04-11T05:00:00Z')).resolves.toBe(1);
	});

	it('are created again for a moved start of the outage', async () => {
		const current = await start();
		const id = await create(current, { announceDays: 7, due: '2027-06-30' });
		await setOpenDate(current, id, { appointmentDate: '2027-04-08' });

		await expect(createAt(current)).resolves.toBe(1);
		await expect(createAt(current, LATER)).resolves.toBe(0);

		await setOpenDate(current, id, { appointmentDate: '2027-04-07' });

		await expect(createAt(current, LATER)).resolves.toBe(1);
	});

	it('ask for the report of an execution, but not of one added as a past one', async () => {
		const current = await start();
		const expected: Changes = { reportExpected: true };
		const done = await create(current, { ...expected, name: 'Erledigt' });
		const past = await create(current, { ...expected, name: 'Nachgetragen' });
		const { dates } = await read(current, done);
		await change(current, ['post', `/dates/${dates[0].id}/done`], {
			...EXECUTION,
			next: '2027-06-30',
			revision: 1,
		});
		await change(current, ['post', `/${past}/past`], { ...EXECUTION, revision: 1 });
		await createAt(current, '2027-02-07T06:00:00Z');

		await expect(reminded(current)).resolves.toStrictEqual([
			'Erika Beispiel: maintenance.report Erledigt',
		]);
	});

	it('name the missing weeks of a month once', async () => {
		const current = await start();
		await createWeekly(current, { due: '2027-01-04' });

		await expect(createAt(current, '2027-02-09T06:00:00Z')).resolves.toBe(0);
		await expect(createAt(current, '2027-02-10T06:00:00Z')).resolves.toBe(1);
		await expect(createAt(current, '2027-02-11T06:00:00Z')).resolves.toBe(0);
		await expect(createAt(current, '2027-03-10T06:00:00Z')).resolves.toBe(1);
	});

	it('leave out an entry that is deleted meanwhile, without stopping the others', async () => {
		const current = await start();
		const entryId = await create(current);
		const reminder = { entryId, key: 'x', kind: 'overdue' } as const;
		const claim = async (): Promise<unknown> =>
			createMaintenanceRemindersRepository(current.db).claim(
				[{ ...reminder, entryId: MISSING_ID }, reminder],
				new Date(MORNING),
			);

		await expect(claim()).resolves.toStrictEqual([reminder]);
		await expect(claim()).resolves.toStrictEqual([]);
	});

	it('go with their entry', async () => {
		const current = await start();
		const id = await create(current);
		await createAt(current);
		await send(current, ['delete', `/${id}`], { revision: 1 });

		await expect(current.db.$count(maintenanceReminders)).resolves.toBe(0);
	});

	describe('between their creation and the digest', () => {
		it.each<[string, (current: Setup, id: string, max: string) => Promise<unknown>]>([
			[
				'the date is done',
				async (current, id) => {
					const { dates, revision } = await read(current, id);
					return change(current, ['post', `/dates/${dates[0].id}/done`], {
						...EXECUTION,
						next: '2027-06-30',
						revision,
					});
				},
			],
			[
				'the due date moves',
				async (current, id) => setOpenDate(current, id, { due: '2027-05-01' }),
			],
			[
				'the entry ends',
				async (current, id) => {
					const { revision } = await read(current, id);
					return change(current, ['post', `/${id}/end`], { revision });
				},
			],
			[
				'the entry is deleted',
				async (current, id) => {
					const { revision } = await read(current, id);
					const res = await send(current, ['delete', `/${id}`], { revision });

					expect(res.status).toBeLessThan(300);
				},
			],
			[
				'someone else becomes responsible',
				async (current, id) => {
					const { revision } = await read(current, id);
					return change(current, ['put', `/${id}`], {
						...fieldsOf({ responsibleIds: [current.board.id] }),
						revision,
					});
				},
			],
			[
				'the person loses the role',
				async (current, _id, max) => current.db.delete(userRoles).where(eq(userRoles.userId, max)),
			],
		])('%s: no mail', async (_case, happen) => {
			const current = await start();
			const max = await addMember(current, 'Max Muster');
			const id = await create(current, { responsibleIds: [max] });

			await expect(createAt(current)).resolves.toBe(1);

			await happen(current, id, max);

			await expect(current.app.get(NotificationDispatcher).digest()).resolves.toStrictEqual({
				failed: 0,
				sent: 0,
				skipped: 1,
			});
			expect(current.sent).toStrictEqual([]);
		});
	});

	it('send nothing to a person who wants no mail', async () => {
		const current = await start();
		await setNotificationMode(current.db, current.board.id, 'off');
		await create(current);

		await expect(runMorning(current)).resolves.toMatchObject({ counts: { reminders: 1 } });
		expect(current.sent).toStrictEqual([]);
		await expect(storedDeliveries(current.app)).resolves.toMatchObject([{ status: 'skipped' }]);
	});

	it('name the entry and the link only', async () => {
		const current = await start();
		await setNotificationMode(current.db, current.board.id, 'immediate');
		const id = await create(current, { name: 'Aufzug', place: 'Haus 1' });
		await runMorning(current);

		const [{ subject, text }] = current.sent;

		expect(current.sent).toHaveLength(1);
		expect(subject).toBe('Überfällig: Aufzug');

		const [line, link] = text.split('\n\n')[1].split('\n');

		expect(line).toBe('„Aufzug“ ist überfällig.');
		expect(new URL(link).pathname).toBe(`/wartung/${id}`);
	});

	it('put many entries into one mail per person', async () => {
		const current = await start();
		const max = await addMember(current, 'Max Muster');
		await setNotificationMode(current.db, max, 'immediate');
		for (const name of ['Aufzug', 'Dach', 'Heizung', 'Keller']) {
			// oxlint-disable-next-line no-await-in-loop -- one request after another
			await create(current, { name });
		}

		await expect(runMorning(current)).resolves.toMatchObject({
			counts: { failed: 0, reminders: 8, sent: 4 },
		});
		expect(current.sent.map(({ kind }) => kind)).toStrictEqual(['notification', 'digest']);
		expect(current.sent[0].to).toBe('max@example.org');
	});

	it('are checked with the same number of queries however many there are', async () => {
		const current = await start();
		const ids = [await create(current), await create(current), await create(current)];
		const deliveries = ids.map((entryId) => ({
			data: { entryId, key: 'x', name: 'x' },
			id: entryId,
			kind: 'maintenance.overdue' as const,
			recipientId: current.board.id,
		}));
		const check = async (count: number): Promise<number> =>
			countQueries(current.app, async () =>
				irrelevantDeliveries(current.db, deliveries.slice(0, count), new Date(MORNING)),
			);

		const one = await check(1);

		await expect(check(3)).resolves.toBe(one);
	});

	it.each([
		['tasks', TaskReminders, 1],
		['maintenance', MaintenanceReminders, 0],
	])('go out apart: those of the %s fail', async (_case, failing, sent) => {
		const current = await start();
		await create(current);
		vi.spyOn(
			current.app.get<TaskReminders | MaintenanceReminders>(failing),
			'create',
		).mockRejectedValueOnce(new TypeError('Sichtprüfung Gelände'));
		const digest = vi.spyOn(current.app.get(NotificationDispatcher), 'digest');
		const logs = captureLogs();

		await expect(runMorning(current)).resolves.toMatchObject({ status: 'failed' });
		expect(digest).toHaveBeenCalledOnce();
		expect(current.sent).toHaveLength(sent);
		expect(logs()).toContain('reminders failed: TypeError');
		expect(logs()).not.toContain('Sichtprüfung');
	});

	it('are created by the next run after a failed one', async () => {
		const current = await start();
		await create(current);
		vi.spyOn(current.app.get(NotificationDispatcher), 'sendNow').mockResolvedValue();
		vi.spyOn(current.app.get(MaintenanceReminders), 'create').mockRejectedValueOnce(
			new TypeError('down'),
		);
		captureLogs();
		await runMorning(current);

		await expect(runMorning(current, LATER)).resolves.toMatchObject({ counts: { reminders: 1 } });
	});
});
