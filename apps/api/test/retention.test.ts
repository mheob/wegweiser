/* oxlint-disable typescript/prefer-readonly-parameter-types -- the fixtures hold a database and dates */
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { API_PATHS, AUTO_ANONYMIZE_REASON } from '@wegweiser/shared';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { DB, type Db } from '#/db/client';
import {
	auditEntries,
	invitations,
	jobLeases,
	jobRuns,
	maintenanceConfirmations,
	maintenanceDates,
	maintenanceEntries,
	maintenanceFiles,
	maintenanceWeeks,
	notificationDeliveries,
	notificationDigests,
	notifications,
	sections,
	serviceProviderContacts,
	serviceProviderTrades,
	serviceProviders,
	sessions,
	taskAttachments,
	taskEvents,
	tasks,
	users,
	verifications,
} from '#/db/schema';
import { RetentionService } from '#/retention/retention.service';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';
import { asOwner } from '#test/db-roles';
import { captureLogs } from '#test/logs';
import { addWaiting } from '#test/notifications';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { answerOf, createUser, signInAs, signedIn, write } from '#test/users';

const NOW = new Date('2027-06-01T03:00:00Z');
const DAY_MS = 86_400_000;
const NOTHING = {
	abandonedUploads: 0,
	archivedProviders: 0,
	attachments: 0,
	deactivatedPeople: 0,
	expiredSignInData: 0,
	invitations: 0,
	jobRuns: 0,
	maintenanceFiles: 0,
	maintenanceParticipants: 0,
	notificationDigests: 0,
	notifications: 0,
	orphanedFiles: 0,
};

/** The times of an invitation, in days before now. */
interface LinkTimes {
	readonly expired?: number;
	readonly revoked?: number;
	readonly used?: number;
}

/**
 * @param days - A number of days; negative for the future.
 * @returns That long before `NOW`.
 */
function daysAgo(days: number): Date {
	return new Date(NOW.getTime() - days * DAY_MS);
}

/**
 * Adds an invitation whose token hash is its name.
 *
 * @param db - The database.
 * @param link - The person and the name.
 * @param link.name - The name.
 * @param link.userId - The person.
 * @param times - What happened to it; default: open and valid.
 */
async function addLink(
	db: Db,
	link: { readonly name: string; readonly userId: string },
	times: LinkTimes,
): Promise<void> {
	const { expired = -1, revoked, used } = times;
	await db.insert(invitations).values({
		expiresAt: daysAgo(expired),
		purpose: 'invite',
		revokedAt: revoked === undefined ? null : daysAgo(revoked),
		tokenHash: link.name,
		usedAt: used === undefined ? null : daysAgo(used),
		userId: link.userId,
	});
}

/**
 * Creates a person who was deactivated at a time.
 *
 * @param app - The app under test.
 * @param deactivatedAt - The time.
 * @returns The person's id.
 */
async function createDeactivated(app: TestApp, deactivatedAt: string): Promise<string> {
	const { id } = await createUser(app);
	await app
		.get<Db>(DB)
		.update(users)
		.set({ deactivatedAt: new Date(deactivatedAt) })
		.where(eq(users.id, id));
	return id;
}

describe('retention', () => {
	let app: TestApp | undefined;

	async function start(): Promise<{ app: TestApp; db: Db; retention: RetentionService }> {
		app = await createTestApp({ clock: { now: () => NOW } });
		return { app, db: app.get<Db>(DB), retention: app.get(RetentionService) };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('deletes old finished notifications', async () => {
		const { app: current, db, retention } = await start();
		const { id: recipientId } = await createUser(current);
		await addWaiting(current, { createdAt: daysAgo(91), recipientId });
		await addWaiting(current, { createdAt: daysAgo(89), recipientId });
		await db.update(notificationDeliveries).set({ status: 'sent' });
		await addWaiting(current, { createdAt: daysAgo(91.5), recipientId });

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, notifications: 1 });

		const left = await db
			.select({ createdAt: notifications.createdAt })
			.from(notifications)
			.orderBy(notifications.createdAt);

		expect(left).toStrictEqual([{ createdAt: daysAgo(91.5) }, { createdAt: daysAgo(89) }]);
		await expect(db.$count(notificationDeliveries)).resolves.toBe(2);
	});

	it('deletes old digest claims', async () => {
		const { app: current, db, retention } = await start();
		const { id: userId } = await createUser(current);
		await db.insert(notificationDigests).values([
			{ createdAt: daysAgo(91), localDate: '2027-03-02', userId },
			{ createdAt: daysAgo(89), localDate: '2027-03-04', userId },
		]);

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, notificationDigests: 1 });
		await expect(
			db.select({ localDate: notificationDigests.localDate }).from(notificationDigests),
		).resolves.toStrictEqual([{ localDate: '2027-03-04' }]);
	});

	it('deletes old invitations', async () => {
		const { app: current, db, retention } = await start();
		const { id: userId } = await createUser(current);
		await addLink(db, { name: 'used-31', userId }, { used: 31 });
		await addLink(db, { name: 'revoked-31', userId }, { revoked: 31 });
		await addLink(db, { name: 'expired-31', userId }, { expired: 31 });
		await addLink(db, { name: 'used-29', userId }, { used: 29 });
		await addLink(db, { name: 'open', userId }, {});

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, invitations: 3 });
		await expect(
			db.select({ name: invitations.tokenHash }).from(invitations).orderBy(invitations.tokenHash),
		).resolves.toStrictEqual([{ name: 'open' }, { name: 'used-29' }]);
	});

	it('deletes expired sign-in data', async () => {
		const { app: current, db, retention } = await start();
		const { id: userId } = await createUser(current);
		await db.insert(sessions).values([
			{ expiresAt: daysAgo(2), token: 'alt', updatedAt: daysAgo(2), userId },
			{ expiresAt: daysAgo(-1), token: 'neu', updatedAt: daysAgo(0), userId },
		]);
		await db.insert(verifications).values([
			{ expiresAt: daysAgo(2), identifier: 'alt', value: 'x' },
			{ expiresAt: daysAgo(-1), identifier: 'neu', value: 'x' },
		]);

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, expiredSignInData: 2 });
		await expect(db.select({ token: sessions.token }).from(sessions)).resolves.toStrictEqual([
			{ token: 'neu' },
		]);
		await expect(
			db.select({ identifier: verifications.identifier }).from(verifications),
		).resolves.toStrictEqual([{ identifier: 'neu' }]);
	});

	it('anonymizes people deactivated more than three years ago', async () => {
		const { app: current, db, retention } = await start();
		const old = await createDeactivated(current, '2024-05-31T12:00:00Z');
		await createDeactivated(current, '2024-06-02T12:00:00Z');
		await createUser(current);

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, deactivatedPeople: 1 });
		await expect(
			db.select({ id: users.id }).from(users).where(eq(users.name, '[anonymized]')),
		).resolves.toStrictEqual([{ id: old }]);

		const [entry] = await db.select().from(auditEntries).orderBy(desc(auditEntries.id));

		expect(entry).toMatchObject({
			action: 'user.anonymized',
			actorId: null,
			reason: AUTO_ANONYMIZE_REASON,
			subjectId: old,
		});
	});

	it('deletes job runs older than 90 days and keeps leases', async () => {
		const { db, retention } = await start();
		const run = { job: 'retention', status: 'succeeded', trigger: 'http' } as const;
		await db.insert(jobRuns).values([
			{ ...run, startedAt: daysAgo(91) },
			{ ...run, startedAt: daysAgo(89) },
		]);
		await db
			.insert(jobLeases)
			.values({ expiresAt: daysAgo(200), holder: randomUUID(), job: 'retention' });

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, jobRuns: 1 });
		await expect(db.select({ at: jobRuns.startedAt }).from(jobRuns)).resolves.toStrictEqual([
			{ at: daysAgo(89) },
		]);
		await expect(db.$count(jobLeases)).resolves.toBe(1);
	});

	it('never touches the history, and a second run finds nothing', async () => {
		const { app: current, db, retention } = await start();
		await createDeactivated(current, '2020-01-01T12:00:00Z');
		await createDeactivated(current, '2020-01-02T12:00:00Z');
		await retention.run();

		await expect(db.$count(auditEntries)).resolves.toBe(2);
		await expect(retention.run()).resolves.toStrictEqual(NOTHING);
		await expect(db.$count(auditEntries)).resolves.toBe(2);
	});
});

/** An app with a disk storage, one project and its first section. */
interface Files {
	readonly app: TestApp;
	readonly db: Db;
	readonly retention: RetentionService;
	readonly storage: FileStorage;
	readonly folder: string;
	readonly userId: string;
	readonly projectId: string;
	readonly sectionId: string;
}

/**
 * @param years - Calendar years before `NOW`.
 * @param days - Days on top; negative makes it younger.
 * @returns That time.
 */
function yearsAgo(years: number, days = 0): Date {
	const date = daysAgo(days);
	date.setUTCFullYear(date.getUTCFullYear() - years);
	return date;
}

/**
 * @param files - The app.
 * @param completedAt - When the task was completed, or null.
 * @param parentId - The task of a sub-task.
 * @returns The new task's id.
 */
async function addTask(files: Files, completedAt: Date | null, parentId?: string): Promise<string> {
	const [{ id }] = await files.db
		.insert(tasks)
		.values({
			completedAt,
			createdBy: files.userId,
			name: 'Dachrinne',
			parentId,
			position: 0,
			projectId: files.projectId,
			sectionId: parentId === undefined ? files.sectionId : null,
		})
		.returning({ id: tasks.id });
	return id;
}

/**
 * Writes a file into the storage's folder, without a row.
 *
 * @param files - The app.
 * @param age - How many days ago it was stored.
 * @returns Its key.
 */
async function addFile(files: Files, age = 2): Promise<string> {
	const key = `attachments/${randomUUID()}.pdf`;
	const file = path.join(files.folder, key);
	await mkdir(path.dirname(file), { recursive: true });
	await writeFile(file, 'Beispiel');
	await utimes(file, daysAgo(age), daysAgo(age));
	return key;
}

/** What differs for one attachment. */
interface AttachmentTimes {
	/** Days before `NOW`. */
	readonly created?: number;
	readonly confirmed?: boolean;
}

/**
 * Adds a row with its file.
 *
 * @param files - The app.
 * @param taskId - The task.
 * @param times - Default: confirmed, two days old.
 * @returns The storage key.
 */
async function addAttachment(
	files: Files,
	taskId: string,
	times: AttachmentTimes = {},
): Promise<string> {
	const { confirmed = true, created = 2 } = times;
	const key = await addFile(files, created);
	await files.db.insert(taskAttachments).values({
		confirmedAt: confirmed ? daysAgo(created) : null,
		contentType: 'application/pdf',
		createdAt: daysAgo(created),
		name: 'Angebot.pdf',
		size: 8,
		storageKey: key,
		taskId,
		uploaderId: files.userId,
	});
	return key;
}

/**
 * Adds an entry of the maintenance with one execution.
 *
 * @param db - The database.
 * @param userId - Who recorded it.
 * @param doneOn - The day it was done.
 * @returns The ids of the entry and the date.
 */
// oxlint-disable-next-line max-params -- where, who and when
async function addExecution(
	db: Db,
	userId: string,
	doneOn: string,
): Promise<{ dateId: string; entryId: string }> {
	const [{ id: entryId }] = await db
		.insert(maintenanceEntries)
		.values({
			createdBy: userId,
			intervalCount: 1,
			intervalUnit: 'year',
			kind: 'inspection',
			name: 'Übung Räumung',
			performer: 'board',
			place: 'Gelände',
			reportExpected: false,
			rhythmStart: doneOn,
		})
		.returning({ id: maintenanceEntries.id });
	const [{ id: dateId }] = await db
		.insert(maintenanceDates)
		.values({
			closedAt: NOW,
			closedBy: userId,
			doneOn,
			due: doneOn,
			entryId,
			note: 'Ohne Zwischenfall',
			originalDue: doneOn,
			participants: 'Max Muster',
			result: 'no_findings',
			state: 'done',
		})
		.returning({ id: maintenanceDates.id });
	return { dateId, entryId };
}

/**
 * Adds a row of an execution with its file.
 *
 * @param files - The app.
 * @param doneOn - The day of the execution.
 * @param times - Default: confirmed, two days old.
 * @returns The storage key.
 */
async function addMaintenanceFile(
	files: Files,
	doneOn: string,
	times: AttachmentTimes = {},
): Promise<string> {
	const { confirmed = true, created = 2 } = times;
	const { dateId } = await addExecution(files.db, files.userId, doneOn);
	const key = await addFile(files, created);
	await files.db.insert(maintenanceFiles).values({
		confirmedAt: confirmed ? daysAgo(created) : null,
		contentType: 'application/pdf',
		createdAt: daysAgo(created),
		dateId,
		name: 'Bericht.pdf',
		size: 8,
		storageKey: key,
		uploaderId: files.userId,
	});
	return key;
}

/**
 * Adds a weekly entry with weeks confirmed in one step and their photo.
 *
 * @param files - The app.
 * @param weeks - Their Mondays.
 * @param times - Default: confirmed, two days old.
 * @returns The id of the entry and the storage key.
 */
async function addWeeksFile(
	files: Files,
	weeks: readonly string[],
	times: AttachmentTimes = {},
): Promise<{ entryId: string; key: string }> {
	const { confirmed = true, created = 2 } = times;
	const [{ id: entryId }] = await files.db
		.insert(maintenanceEntries)
		.values({
			createdBy: files.userId,
			intervalCount: 1,
			intervalUnit: 'week',
			kind: 'own_check',
			name: 'Sichtprüfung Treppenhaus',
			performer: 'house_staff',
			place: 'Treppenhaus',
			reportExpected: false,
			rhythmStart: weeks[0],
		})
		.returning({ id: maintenanceEntries.id });
	const [{ id: confirmationId }] = await files.db
		.insert(maintenanceConfirmations)
		.values({ createdBy: files.userId, entryId })
		.returning({ id: maintenanceConfirmations.id });
	await files.db.insert(maintenanceWeeks).values(
		weeks.map((week) => ({
			confirmationId,
			entryId,
			markedBy: files.userId,
			result: 'no_findings' as const,
			state: 'confirmed' as const,
			week,
		})),
	);
	const key = await addFile(files, created);
	await files.db.insert(maintenanceFiles).values({
		confirmationId,
		confirmedAt: confirmed ? daysAgo(created) : null,
		contentType: 'image/jpeg',
		createdAt: daysAgo(created),
		name: 'Liste.jpg',
		size: 8,
		storageKey: key,
		uploaderId: files.userId,
	});
	return { entryId, key };
}

/**
 * @param files - The app.
 * @returns The keys of the rows of executions and confirmed weeks, sorted.
 */
async function maintenanceKeys(files: Files): Promise<string[]> {
	const rows = await files.db.select({ key: maintenanceFiles.storageKey }).from(maintenanceFiles);
	return rows.map((row: Readonly<{ key: string }>) => row.key).toSorted();
}

/**
 * @param files - The app.
 * @returns The keys of the stored files, sorted.
 */
async function storedKeys(files: Files): Promise<string[]> {
	const names = await readdir(path.join(files.folder, 'attachments')).catch(() => []);
	return names.map((name) => `attachments/${name}`).toSorted();
}

/**
 * @param files - The app.
 * @returns The keys of the rows, sorted.
 */
async function rowKeys(files: Files): Promise<string[]> {
	const rows = await files.db.select({ key: taskAttachments.storageKey }).from(taskAttachments);
	return rows.map((row: Readonly<{ key: string }>) => row.key).toSorted();
}

/**
 * @param files - The app.
 * @param count - How many.
 * @param age - Their age in days.
 * @returns The keys of that many files without a row.
 */
async function addOrphans(files: Files, count: number, age = 2): Promise<string[]> {
	return Promise.all(Array.from({ length: count }, async () => addFile(files, age)));
}

/**
 * @param files - The app.
 * @param taskId - The task.
 * @param at - When it was reopened.
 */
async function addReopening(files: Files, taskId: string, at: Date): Promise<void> {
	await files.db.insert(taskEvents).values({
		actorId: files.userId,
		kind: 'reopened',
		occurredAt: at,
		projectId: files.projectId,
		taskId,
	});
}

/**
 * Makes the storage list these files in two pages, all of them old.
 *
 * @param files - The app.
 * @param first - The keys of the first page.
 * @param second - The keys of the second page.
 */
function listInPages(files: Files, first: string[], second: string[]): void {
	const storedAt = daysAgo(2);
	vi.spyOn(files.storage, 'list').mockImplementation(
		// oxlint-disable-next-line typescript/require-await -- the interface is asynchronous
		async (cursor) => {
			const keys = cursor === 'next' ? second : first;
			const page = { files: keys.map((key) => ({ key, storedAt })) };
			return cursor === 'next' ? page : { ...page, cursor: 'next' };
		},
	);
}

describe('retention of attachments', () => {
	let app: TestApp | undefined;
	const folders: string[] = [];

	async function start(now: Date = NOW): Promise<Files> {
		const folder = await mkdtemp(path.join(tmpdir(), 'wegweiser-retention-'));
		folders.push(folder);
		app = await createTestApp({ clock: { now: () => now }, config: { fileStorageDir: folder } });
		const admin = await signedIn(app);
		const projectId = await createProject(app, admin.cookie, 'Dach');
		const db = app.get<Db>(DB);
		const [section] = await db
			.select({ id: sections.id })
			.from(sections)
			.where(eq(sections.projectId, projectId));
		return {
			app,
			db,
			folder,
			projectId,
			retention: app.get(RetentionService),
			sectionId: section.id,
			storage: app.get<FileStorage>(FILE_STORAGE),
			userId: admin.id,
		};
	}

	afterEach(async () => {
		vi.restoreAllMocks();
		await app?.close();
		app = undefined;
		await Promise.all(
			folders.splice(0).map(async (folder) => rm(folder, { force: true, recursive: true })),
		);
	});

	it('deletes rows and files ten years after the completion', async () => {
		const files = await start();
		const young = await addAttachment(files, await addTask(files, yearsAgo(10, -1)));
		await addAttachment(files, await addTask(files, yearsAgo(10, 1)));
		const open = await addAttachment(files, await addTask(files, null));

		await expect(files.retention.run()).resolves.toMatchObject({ attachments: 1 });
		await expect(rowKeys(files)).resolves.toStrictEqual([young, open].toSorted());
		await expect(storedKeys(files)).resolves.toStrictEqual([young, open].toSorted());
	});

	it('keeps the files of a reopened task', async () => {
		const files = await start();
		const taskId = await addTask(files, yearsAgo(11));
		const key = await addAttachment(files, taskId);
		await files.db.update(tasks).set({ completedAt: null }).where(eq(tasks.id, taskId));

		await expect(files.retention.run()).resolves.toMatchObject({ attachments: 0 });
		await expect(storedKeys(files)).resolves.toStrictEqual([key]);
	});

	it('counts a sub-task from its own completion, else from its parent', async () => {
		const files = await start();
		const oldParent = await addTask(files, yearsAgo(11));
		const newParent = await addTask(files, yearsAgo(1));
		const openParent = await addTask(files, null);
		const kept = [
			// Own date, younger than the parent's.
			await addAttachment(files, await addTask(files, yearsAgo(1), oldParent)),
			// Parent's date, young.
			await addAttachment(files, await addTask(files, null, newParent)),
			// Neither.
			await addAttachment(files, await addTask(files, null, openParent)),
		];
		// Own date under an open parent, and the parent's date.
		await addAttachment(files, await addTask(files, yearsAgo(11), openParent));
		await addAttachment(files, await addTask(files, null, oldParent));

		await expect(files.retention.run()).resolves.toMatchObject({ attachments: 2 });
		await expect(rowKeys(files)).resolves.toStrictEqual(kept.toSorted());
		await expect(storedKeys(files)).resolves.toStrictEqual(kept.toSorted());
	});

	it('stops the clock of a sub-task that was reopened after its parent was completed', async () => {
		const files = await start();
		const parent = await addTask(files, yearsAgo(11));
		const reopenedAfter = await addTask(files, null, parent);
		const reopenedBefore = await addTask(files, null, parent);
		await addReopening(files, reopenedAfter, yearsAgo(10, 180));
		// The parent was completed after this one, so its date counts again.
		await addReopening(files, reopenedBefore, yearsAgo(12));
		const kept = await addAttachment(files, reopenedAfter);
		await addAttachment(files, reopenedBefore);

		await expect(files.retention.run()).resolves.toMatchObject({ attachments: 1 });
		await expect(rowKeys(files)).resolves.toStrictEqual([kept]);
		await expect(storedKeys(files)).resolves.toStrictEqual([kept]);
	});

	it('counts ten years back from 29 February to 28 February', async () => {
		const files = await start(new Date('2028-02-29T03:00:00Z'));
		const kept = await addAttachment(files, await addTask(files, new Date('2018-02-28T12:00:00Z')));
		await addAttachment(files, await addTask(files, new Date('2018-02-27T12:00:00Z')));

		await expect(files.retention.run()).resolves.toMatchObject({ attachments: 1 });
		await expect(rowKeys(files)).resolves.toStrictEqual([kept]);
	});

	it('deletes unconfirmed uploads after 24 hours', async () => {
		const files = await start();
		const taskId = await addTask(files, null);
		const young = await addAttachment(files, taskId, { confirmed: false, created: 0.9 });
		const confirmed = await addAttachment(files, taskId, { created: 30 });
		await addAttachment(files, taskId, { confirmed: false, created: 1.1 });

		await expect(files.retention.run()).resolves.toMatchObject({
			abandonedUploads: 1,
			orphanedFiles: 0,
		});
		await expect(rowKeys(files)).resolves.toStrictEqual([young, confirmed].toSorted());
		await expect(storedKeys(files)).resolves.toStrictEqual([young, confirmed].toSorted());
	});

	it('removes old files that no row has, and keeps young ones', async () => {
		const files = await start();
		const known = await addAttachment(files, await addTask(files, null), { created: 30 });
		const young = await addFile(files, 0.9);
		await addFile(files, 1.1);

		await expect(files.retention.run()).resolves.toMatchObject({ orphanedFiles: 1 });
		await expect(storedKeys(files)).resolves.toStrictEqual([known, young].toSorted());
	});

	it('fails when a file cannot be removed, and the next run removes it', async () => {
		const files = await start();
		const known = await addAttachment(files, await addTask(files, null));
		await addAttachment(files, await addTask(files, yearsAgo(11)));
		await files.db.insert(jobRuns).values({
			job: 'retention',
			startedAt: daysAgo(91),
			status: 'succeeded',
			trigger: 'http',
		});
		const logged = captureLogs();
		const remove = vi.spyOn(files.storage, 'remove').mockRejectedValue(new Error('unreachable'));

		await expect(files.retention.run()).rejects.toThrow('attachments, orphanedFiles');
		// The other rules ran.
		await expect(Promise.all([files.db.$count(jobRuns), rowKeys(files)])).resolves.toStrictEqual([
			0,
			[known],
		]);
		expect(logged()).toContain('Retention rule attachments failed');

		remove.mockRestore();

		await expect(files.retention.run()).resolves.toMatchObject({ orphanedFiles: 1 });
		await expect(storedKeys(files)).resolves.toStrictEqual([known]);
	});

	it('keeps a file whose row is added while the storage is listed', async () => {
		const files = await start();
		const taskId = await addTask(files, null);
		const known = await addAttachment(files, taskId);
		const added: string[] = [];
		const list = files.storage.list.bind(files.storage);
		vi.spyOn(files.storage, 'list').mockImplementation(async (cursor) => {
			added.push(await addAttachment(files, taskId));
			return list(cursor);
		});

		await expect(files.retention.run()).resolves.toMatchObject({ orphanedFiles: 0 });

		expect(added).toHaveLength(1);
		await expect(storedKeys(files)).resolves.toStrictEqual([known, ...added].toSorted());
	});

	it('fails when the storage cannot be listed', async () => {
		const files = await start();
		captureLogs();
		vi.spyOn(files.storage, 'list').mockRejectedValue(new Error('unreachable'));

		await expect(files.retention.run()).rejects.toThrow('orphanedFiles');
	});

	it('removes nothing while the table is empty', async () => {
		const files = await start();
		const orphans = await addOrphans(files, 1);
		const logged = captureLogs();

		await expect(files.retention.run()).rejects.toThrow('orphanedFiles');
		await expect(storedKeys(files)).resolves.toStrictEqual(orphans);
		expect(logged()).toContain('OrphanSafetyStopError');
	});

	it('removes nothing when most of more than 20 files are unknown', async () => {
		const files = await start();
		await addAttachment(files, await addTask(files, null));
		await addOrphans(files, 21);
		const logged = captureLogs();

		await expect(files.retention.run()).rejects.toThrow('orphanedFiles');
		await expect(storedKeys(files)).resolves.toHaveLength(22);
		expect(logged()).toContain('OrphanSafetyStopError');
	});

	it('removes 20 unknown files, however few are known', async () => {
		const files = await start();
		const known = await addAttachment(files, await addTask(files, null));
		await addOrphans(files, 20);

		await expect(files.retention.run()).resolves.toMatchObject({ orphanedFiles: 20 });
		await expect(storedKeys(files)).resolves.toStrictEqual([known]);
	});

	it('removes an orphan on a later page, and compares with the files of all pages', async () => {
		const files = await start();
		const taskId = await addTask(files, null);
		const known: string[] = [];
		for (let index = 0; index < 21; index += 1) {
			// oxlint-disable-next-line no-await-in-loop -- one row after the other
			known.push(await addAttachment(files, taskId));
		}
		// Alone, the second page would be all unknown, and more than 20.
		listInPages(files, known, await addOrphans(files, 21));

		await expect(files.retention.run()).resolves.toMatchObject({ orphanedFiles: 21 });
		await expect(storedKeys(files)).resolves.toStrictEqual(known.toSorted());
	});

	it('stops when only all pages together hold too many unknown files', async () => {
		const files = await start();
		const known = await addAttachment(files, await addTask(files, null));
		const orphans = await addOrphans(files, 22);
		listInPages(files, orphans.slice(0, 11), [known, ...orphans.slice(11)]);
		captureLogs();

		await expect(files.retention.run()).rejects.toThrow('orphanedFiles');
		await expect(storedKeys(files)).resolves.toHaveLength(23);
	});

	it('removes at most 100 per run, the oldest first', async () => {
		const files = await start();
		const taskId = await addTask(files, null);
		for (let index = 0; index < 101; index += 1) {
			// oxlint-disable-next-line no-await-in-loop -- as many known as unknown: exactly half
			await addAttachment(files, taskId);
		}
		await addOrphans(files, 100, 3);
		const [youngest] = await addOrphans(files, 1, 2);

		await expect(files.retention.run()).resolves.toMatchObject({ orphanedFiles: 100 });

		const left = await storedKeys(files);

		expect(left).toHaveLength(102);
		expect(left).toContain(youngest);
		await expect(files.retention.run()).resolves.toMatchObject({ orphanedFiles: 1 });
	});

	describe('of the maintenance', () => {
		it('keeps a confirmed file that is older than a day, beside a file of a task', async () => {
			const files = await start();
			const ofTask = await addAttachment(files, await addTask(files, null), { created: 30 });
			const ofExecution = await addMaintenanceFile(files, '2027-04-01', { created: 30 });

			await expect(files.retention.run()).resolves.toMatchObject({
				maintenanceFiles: 0,
				orphanedFiles: 0,
			});
			await expect(storedKeys(files)).resolves.toStrictEqual([ofTask, ofExecution].toSorted());
		});

		it('keeps it when there is no file of a task, and still removes one without a row', async () => {
			const files = await start();
			const key = await addMaintenanceFile(files, '2027-04-01', { created: 30 });
			await addFile(files);

			await expect(files.retention.run()).resolves.toMatchObject({ orphanedFiles: 1 });
			await expect(storedKeys(files)).resolves.toStrictEqual([key]);
		});

		it('judges by the files of tasks and executions together whether most are unknown', async () => {
			const files = await start();
			const known: string[] = [];
			const taskId = await addTask(files, null);
			for (let index = 0; index < 11; index += 1) {
				// oxlint-disable-next-line no-await-in-loop -- one row after the other
				const ofTask = await addAttachment(files, taskId);
				// oxlint-disable-next-line no-await-in-loop -- one row after the other
				known.push(ofTask, await addMaintenanceFile(files, '2027-04-01'));
			}
			// More than 20, and more than half without the files of either table.
			await addOrphans(files, 21);

			await expect(files.retention.run()).resolves.toMatchObject({ orphanedFiles: 21 });
			await expect(storedKeys(files)).resolves.toStrictEqual(known.toSorted());
		});

		it('deletes rows and files more than ten years after the execution', async () => {
			const files = await start();
			const exact = await addMaintenanceFile(files, '2017-06-01');
			const younger = await addMaintenanceFile(files, '2017-06-02');
			await addMaintenanceFile(files, '2017-05-31');
			await addMaintenanceFile(files, '2017-05-31', { confirmed: false, created: 0.5 });

			await expect(files.retention.run()).resolves.toMatchObject({
				maintenanceFiles: 2,
				orphanedFiles: 0,
			});
			await expect(maintenanceKeys(files)).resolves.toStrictEqual([exact, younger].toSorted());
			await expect(storedKeys(files)).resolves.toStrictEqual([exact, younger].toSorted());
		});

		it('deletes only what is due when a run comes years late', async () => {
			const files = await start(new Date('2031-06-01T03:00:00Z'));
			const younger = await addMaintenanceFile(files, '2021-06-02');
			await addMaintenanceFile(files, '2018-01-15');
			await addMaintenanceFile(files, '2021-05-31');

			await expect(files.retention.run()).resolves.toMatchObject({ maintenanceFiles: 2 });
			await expect(storedKeys(files)).resolves.toStrictEqual([younger]);
		});

		it.each([
			// Already the next day in Berlin.
			['2027-05-31T22:30:00Z', '2017-06-01', '2017-05-31'],
			['2028-02-29T03:00:00Z', '2018-02-28', '2018-02-27'],
			['2028-02-28T23:30:00Z', '2018-02-28', '2018-02-27'],
		])('counts calendar days in Berlin: %s', async (now, kept, deleted) => {
			const files = await start(new Date(now));
			const key = await addMaintenanceFile(files, kept);
			await addMaintenanceFile(files, deleted);

			await expect(files.retention.run()).resolves.toMatchObject({ maintenanceFiles: 1 });
			await expect(maintenanceKeys(files)).resolves.toStrictEqual([key]);
		});

		it('deletes unconfirmed uploads after 24 hours', async () => {
			const files = await start();
			const young = await addMaintenanceFile(files, '2027-04-01', {
				confirmed: false,
				created: 0.9,
			});
			const confirmed = await addMaintenanceFile(files, '2027-04-01', { created: 30 });
			await addMaintenanceFile(files, '2027-04-01', { confirmed: false, created: 1.1 });
			await addAttachment(files, await addTask(files, null), { confirmed: false, created: 1.1 });

			await expect(files.retention.run()).resolves.toMatchObject({
				abandonedUploads: 2,
				orphanedFiles: 0,
			});
			await expect(maintenanceKeys(files)).resolves.toStrictEqual([young, confirmed].toSorted());
			await expect(storedKeys(files)).resolves.toStrictEqual([young, confirmed].toSorted());
		});

		it('keeps the abandoned uploads of tasks when deleting those of executions fails', async () => {
			const files = await start();
			const old = { confirmed: false, created: 1.1 };
			const ofTask = await addAttachment(files, await addTask(files, null), old);
			const ofExecution = await addMaintenanceFile(files, '2027-04-01', old);
			await asOwner(files.db, async () => {
				await files.db.execute(
					sql`create function refuse() returns trigger language plpgsql as 'begin raise exception ''refused''; end'`,
				);
				await files.db.execute(
					sql`create trigger refuse before delete on maintenance_files for each row execute function refuse()`,
				);
			});
			captureLogs();

			await expect(files.retention.run()).rejects.toThrow('abandonedUploads');
			await expect(rowKeys(files)).resolves.toStrictEqual([ofTask]);
			await expect(storedKeys(files)).resolves.toStrictEqual([ofTask, ofExecution].toSorted());
		});

		it('keeps the photo of confirmed weeks that is older than a day', async () => {
			const files = await start();
			const { key } = await addWeeksFile(files, ['2027-04-05'], { created: 30 });
			await addFile(files);

			await expect(files.retention.run()).resolves.toMatchObject({
				abandonedUploads: 0,
				maintenanceFiles: 0,
				orphanedFiles: 1,
			});
			await expect(maintenanceKeys(files)).resolves.toStrictEqual([key]);
			await expect(storedKeys(files)).resolves.toStrictEqual([key]);
		});

		// The run is on 1 June 2027. 28 May 2017 is a Sunday, as is 4 June.
		it('deletes a photo ten years after the Sunday of its latest week, and keeps the weeks', async () => {
			const files = await start();
			const old = await addWeeksFile(files, ['2017-05-15', '2017-05-22']);
			const unconfirmed = await addWeeksFile(files, ['2017-05-22'], {
				confirmed: false,
				created: 0.5,
			});
			const young = await addWeeksFile(files, ['2017-05-15', '2017-05-29']);
			await addMaintenanceFile(files, '2017-05-31');

			await expect(files.retention.run()).resolves.toMatchObject({
				maintenanceFiles: 3,
				orphanedFiles: 0,
			});
			await expect(maintenanceKeys(files)).resolves.toStrictEqual([young.key]);
			await expect(storedKeys(files)).resolves.toStrictEqual([young.key]);
			await expect(files.db.$count(maintenanceWeeks)).resolves.toBe(5);

			const entries = await files.db
				.select({ id: maintenanceEntries.id, revision: maintenanceEntries.revision })
				.from(maintenanceEntries)
				.where(eq(maintenanceEntries.intervalUnit, 'week'));

			expect(new Map(entries.map(({ id, revision }) => [id, revision]))).toStrictEqual(
				new Map([
					[old.entryId, 2],
					[unconfirmed.entryId, 2],
					[young.entryId, 1],
				]),
			);
		});

		it.each([
			// Sunday, 28 May 2017, is the cutoff itself, and the day before it.
			['2027-05-28T03:00:00Z', 0],
			['2027-05-29T03:00:00Z', 1],
		])('counts the Sunday of a week to the day: %s', async (now, deleted) => {
			const files = await start(new Date(now));
			await addWeeksFile(files, ['2017-05-22']);

			await expect(files.retention.run()).resolves.toMatchObject({ maintenanceFiles: deleted });
		});
	});
});

describe('retention of the participants of the maintenance', () => {
	let app: TestApp | undefined;

	async function start(): Promise<{
		app: TestApp;
		db: Db;
		retention: RetentionService;
		userId: string;
	}> {
		app = await createTestApp({ clock: { now: () => NOW } });
		const { id: userId } = await createUser(app, { methods: ['passkey'], roles: ['board'] });
		return { app, db: app.get<Db>(DB), retention: app.get(RetentionService), userId };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('deletes them more than ten years after the execution, without a storage too', async () => {
		const { db, retention, userId } = await start();
		const old = await addExecution(db, userId, '2017-05-31');
		const exact = await addExecution(db, userId, '2017-06-01');

		await expect(retention.run()).resolves.toStrictEqual({
			...NOTHING,
			maintenanceParticipants: 1,
		});

		const dates = await db.select().from(maintenanceDates).orderBy(maintenanceDates.doneOn);
		const kept = { note: 'Ohne Zwischenfall', result: 'no_findings', state: 'done' };

		expect(dates).toMatchObject([
			{ ...kept, doneOn: '2017-05-31', id: old.dateId, participants: null },
			{ ...kept, doneOn: '2017-06-01', id: exact.dateId, participants: 'Max Muster' },
		]);
		await expect(retention.run()).resolves.toStrictEqual(NOTHING);
	});

	it('refuses a correction based on the state before', async () => {
		const { app: current, db, retention, userId } = await start();
		const { dateId } = await addExecution(db, userId, '2017-05-31');
		await retention.run();
		// The run also deletes sessions, by the time of the test.
		const cookie = await signInAs(current, userId);
		const route = ['put', `${API_PATHS.maintenance}/dates/${dateId}/record`] as const;
		const res = await write(current, cookie, route).send({
			doneOn: '2017-05-31',
			note: 'Ohne Zwischenfall',
			participants: 'Max Muster',
			reportSeen: false,
			result: 'no_findings',
			revision: 1,
		});

		expect(answerOf(res)).toStrictEqual({ body: { error: 'maintenance_changed' }, status: 409 });
		await expect(
			db.select({ participants: maintenanceDates.participants }).from(maintenanceDates),
		).resolves.toStrictEqual([{ participants: null }]);
	});
});

const DETAILS = {
	address: 'Musterstraße 1\n12345 Musterstadt',
	email: 'info@example.org',
	note: 'Nur vormittags.',
	phone: '0800 555 02',
};
const NO_DETAILS = { address: null, email: null, note: null, phone: null };

/**
 * Adds a provider with every detail, a trade and a contact.
 *
 * @param db - The database.
 * @param createdBy - Who created it.
 * @param archivedAt - When it was archived, or null.
 * @returns Its id.
 */
async function addProvider(db: Db, createdBy: string, archivedAt: Date | null): Promise<string> {
	const [{ id }] = await db
		.insert(serviceProviders)
		.values({ ...DETAILS, archivedAt, company: 'Beispiel GmbH', createdBy })
		.returning({ id: serviceProviders.id });
	await db
		.insert(serviceProviderTrades)
		.values({ position: 0, providerId: id, trade: 'Dachdecker' });
	await db
		.insert(serviceProviderContacts)
		.values({ name: 'Max Muster', phone: '0800 555 03', position: 0, providerId: id });
	return id;
}

/**
 * @param db - The database.
 * @param id - A provider.
 * @returns What is stored of it.
 */
async function stored(db: Db, id: string): Promise<object> {
	const [row] = await db.select().from(serviceProviders).where(eq(serviceProviders.id, id));
	const { address, company, email, note, phone, revision } = row;
	return {
		address,
		company,
		contacts: await db.$count(serviceProviderContacts, eq(serviceProviderContacts.providerId, id)),
		email,
		note,
		phone,
		revision,
		trades: await db.$count(serviceProviderTrades, eq(serviceProviderTrades.providerId, id)),
	};
}

const KEPT = { ...DETAILS, company: 'Beispiel GmbH', contacts: 1, revision: 1, trades: 1 };
const CLEANED = { ...KEPT, ...NO_DETAILS, contacts: 0, revision: 2 };

describe('retention of service providers', () => {
	let app: TestApp | undefined;

	async function start(now = NOW): Promise<{
		app: TestApp;
		db: Db;
		retention: RetentionService;
		userId: string;
	}> {
		app = await createTestApp({ clock: { now: () => now } });
		const { id: userId } = await createUser(app, { methods: ['passkey'] });
		return { app, db: app.get<Db>(DB), retention: app.get(RetentionService), userId };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('deletes the details three years after the archive, and keeps company and trades', async () => {
		const { db, retention, userId } = await start();
		const old = await addProvider(db, userId, yearsAgo(3, 1));
		const young = await addProvider(db, userId, yearsAgo(3, -1));
		const used = await addProvider(db, userId, null);

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, archivedProviders: 1 });
		await expect(stored(db, old)).resolves.toStrictEqual(CLEANED);
		await expect(stored(db, young)).resolves.toStrictEqual(KEPT);
		await expect(stored(db, used)).resolves.toStrictEqual(KEPT);
	});

	it('counts only providers that still hold a detail', async () => {
		const { db, retention, userId } = await start();
		const onlyContact = await addProvider(db, userId, yearsAgo(4));
		const onlyNote = await addProvider(db, userId, yearsAgo(4));
		const nothing = await addProvider(db, userId, yearsAgo(4));
		await db
			.update(serviceProviders)
			.set(NO_DETAILS)
			.where(inArray(serviceProviders.id, [onlyContact, nothing]));
		await db
			.update(serviceProviders)
			.set({ ...NO_DETAILS, note: 'Nur vormittags.' })
			.where(eq(serviceProviders.id, onlyNote));
		await db
			.delete(serviceProviderContacts)
			.where(inArray(serviceProviderContacts.providerId, [onlyNote, nothing]));

		await expect(retention.run()).resolves.toStrictEqual({ ...NOTHING, archivedProviders: 2 });
		await expect(stored(db, onlyContact)).resolves.toStrictEqual(CLEANED);
		await expect(stored(db, onlyNote)).resolves.toStrictEqual(CLEANED);
		await expect(stored(db, nothing)).resolves.toStrictEqual({ ...CLEANED, revision: 1 });
	});

	it('finds nothing in a second run', async () => {
		const { db, retention, userId } = await start();
		const id = await addProvider(db, userId, yearsAgo(4));
		await retention.run();

		await expect(retention.run()).resolves.toStrictEqual(NOTHING);
		await expect(stored(db, id)).resolves.toStrictEqual(CLEANED);
	});

	it('deletes nothing when it fails after the contacts', async () => {
		const { db, retention, userId } = await start();
		const id = await addProvider(db, userId, yearsAgo(4));
		// Refuses the new revision, the last step of the rule.
		await asOwner(db, async () =>
			db.execute(
				sql`alter table service_providers add constraint first_revision check (revision = 1)`,
			),
		);
		const logged = captureLogs();

		await expect(retention.run()).rejects.toThrow('archivedProviders');
		expect(logged()).toContain('Retention rule archivedProviders failed');
		await expect(stored(db, id)).resolves.toStrictEqual(KEPT);
	});

	it('stops with a restore, and counts from the new date after another archive', async () => {
		const { app: current, db, retention, userId } = await start();
		const restored = await addProvider(db, userId, yearsAgo(4));
		const again = await addProvider(db, userId, yearsAgo(4));
		const cookie = await signInAs(current, userId);
		const post = async (id: string, action: string): Promise<number> => {
			const route = ['post', `${API_PATHS.providers}/${id}/${action}`] as const;
			const res = await write(current, cookie, route);
			return res.status;
		};

		const statuses = [
			await post(restored, 'restore'),
			await post(again, 'restore'),
			await post(again, 'archive'),
		];

		expect(statuses).toStrictEqual([204, 204, 204]);
		await expect(retention.run()).resolves.toMatchObject({ archivedProviders: 0 });
		await expect(stored(db, restored)).resolves.toStrictEqual({ ...KEPT, revision: 2 });
		await expect(stored(db, again)).resolves.toStrictEqual({ ...KEPT, revision: 3 });
	});

	it('refuses a save based on the state before', async () => {
		const { app: current, db, retention, userId } = await start();
		const id = await addProvider(db, userId, yearsAgo(4));
		await retention.run();
		// The run also deletes sessions, by the time of the test.
		const cookie = await signInAs(current, userId);

		const res = await write(current, cookie, ['put', `${API_PATHS.providers}/${id}`]).send({
			...DETAILS,
			company: 'Beispiel GmbH',
			contacts: [],
			revision: 1,
			trades: [],
		});

		expect(answerOf(res)).toStrictEqual({ body: { error: 'provider_changed' }, status: 409 });
		await expect(stored(db, id)).resolves.toStrictEqual(CLEANED);
	});

	// The page shows the same date (`providerDetailsUntil`).
	it.each([
		['2031-02-28T09:00:00Z', 0],
		['2031-02-28T11:00:00Z', 1],
	])('takes 28 February for an archive on 29 February: %s', async (now, count) => {
		const { db, retention, userId } = await start(new Date(now));
		await addProvider(db, userId, new Date('2028-02-29T10:00:00Z'));

		await expect(retention.run()).resolves.toMatchObject({ archivedProviders: count });
	});
});
