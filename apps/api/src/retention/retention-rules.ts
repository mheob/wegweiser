/* oxlint-disable typescript/prefer-readonly-parameter-types -- the context holds a database and a storage */
import { AUTO_ANONYMIZE_REASON, MAINTENANCE_RETENTION_YEARS, addYears } from '@wegweiser/shared';

import { deleteAbandonedUploads, deleteExpiredAttachments } from '#/db/attachment-retention';
import type { Db } from '#/db/client';
import { deleteExpiredMaintenanceFiles, deleteParticipants } from '#/db/maintenance-retention';
import { deleteProviderDetails } from '#/db/provider-retention';
import {
	deleteDigestClaims,
	deleteExpiredSignInData,
	deleteInvitations,
	deleteJobRuns,
	deleteNotifications,
	peopleToAnonymize,
} from '#/db/retention';
import { berlinDate } from '#/notifications/berlin-time';
import { removeOrphanedFiles } from '#/retention/orphaned-files';
import type { FileStorage } from '#/storage/file-storage';
import type { UsersService } from '#/users/users.service';

const DAY_MS = 86_400_000;
const NOTIFICATION_DAYS = 90;
const INVITATION_DAYS = 30;
const JOB_RUN_DAYS = 90;
const EXPIRED_SIGN_IN_DAYS = 1;
/** How long a deactivated person keeps their data (issue #50). */
const DEACTIVATED_YEARS = 3;
/** The most people one run anonymizes. */
const PEOPLE_PER_RUN = 50;
/** How long the files of a task are kept after its completion. */
const ATTACHMENT_RETENTION_YEARS = 10;
/** After this time an unconfirmed upload, or a file without a row, is not in use any more. */
const UPLOAD_LEFTOVER_DAYS = 1;

/** What a rule works with. */
interface RetentionContext {
	readonly db: Db;
	readonly now: Readonly<Date>;
	readonly users: Pick<UsersService, 'anonymize'>;
	/** Null without a storage: then the rules of files do nothing. */
	readonly storage: FileStorage | null;
}

/** One kind of data and how long it is kept. */
interface RetentionRule {
	readonly name: string;
	/** @returns How many rows or files it deleted or changed. */
	readonly run: (context: RetentionContext) => Promise<number>;
}

/**
 * @param now - The time.
 * @param days - A number of days.
 * @returns That long before.
 */
function daysBefore(now: Readonly<Date>, days: number): Date {
	return new Date(now.getTime() - days * DAY_MS);
}

/**
 * @param now - The time.
 * @returns The day in Berlin from which on executions and weeks of the maintenance keep everything.
 */
function maintenanceCutoff(now: Readonly<Date>): string {
	// A day without a time is its midnight in UTC, where `addYears` counts.
	const day = addYears(new Date(berlinDate(now)), -MAINTENANCE_RETENTION_YEARS);
	return day.toISOString().slice(0, 'yyyy-MM-dd'.length);
}

/**
 * Removes the files of rows that a rule has deleted. A failure fails the rule; the files then have
 * no row, and `orphanedFiles` removes them.
 *
 * @param storage - The storage.
 * @param keys - Their keys.
 * @returns How many there are.
 */
async function removeDeleted(storage: FileStorage, keys: readonly string[]): Promise<number> {
	if (keys.length > 0) await storage.remove(keys);
	return keys.length;
}

/**
 * How long data is kept. The audit history is in no rule: it is never deleted. A feature that stores
 * data with a period adds its rule here (docs/agents/security.md).
 */
const RETENTION_RULES: readonly RetentionRule[] = [
	{
		name: 'notifications',
		run: async ({ db, now }) => deleteNotifications(db, daysBefore(now, NOTIFICATION_DAYS)),
	},
	{
		name: 'notificationDigests',
		run: async ({ db, now }) => deleteDigestClaims(db, daysBefore(now, NOTIFICATION_DAYS)),
	},
	{
		name: 'invitations',
		run: async ({ db, now }) => deleteInvitations(db, daysBefore(now, INVITATION_DAYS)),
	},
	{
		name: 'expiredSignInData',
		run: async ({ db, now }) => deleteExpiredSignInData(db, daysBefore(now, EXPIRED_SIGN_IN_DAYS)),
	},
	{
		name: 'jobRuns',
		run: async ({ db, now }) => deleteJobRuns(db, daysBefore(now, JOB_RUN_DAYS)),
	},
	{
		name: 'deactivatedPeople',
		async run({ db, now, users }) {
			const before = addYears(now, -DEACTIVATED_YEARS);
			const ids = await peopleToAnonymize(db, before, PEOPLE_PER_RUN);
			for (const id of ids) {
				// One transaction per person, one after another.
				// oxlint-disable-next-line no-await-in-loop -- see above
				await users.anonymize(null, id, AUTO_ANONYMIZE_REASON);
			}
			return ids.length;
		},
	},
	{
		name: 'archivedProviders',
		run: async ({ db, now }) => deleteProviderDetails(db, now),
	},
	{
		name: 'maintenanceParticipants',
		run: async ({ db, now }) => deleteParticipants(db, maintenanceCutoff(now)),
	},
	// Rows first, then files: a file without a row is removed later, a row without its file never.
	{
		name: 'attachments',
		async run({ db, now, storage }) {
			if (storage === null) return 0;
			const before = addYears(now, -ATTACHMENT_RETENTION_YEARS);
			return removeDeleted(storage, await deleteExpiredAttachments(db, before));
		},
	},
	{
		name: 'maintenanceFiles',
		async run({ db, now, storage }) {
			if (storage === null) return 0;
			const keys = await deleteExpiredMaintenanceFiles(db, maintenanceCutoff(now));
			return removeDeleted(storage, keys);
		},
	},
	{
		name: 'abandonedUploads',
		async run({ db, now, storage }) {
			if (storage === null) return 0;
			const before = daysBefore(now, UPLOAD_LEFTOVER_DAYS);
			return removeDeleted(storage, await deleteAbandonedUploads(db, before));
		},
	},
	{
		name: 'orphanedFiles',
		run: async ({ db, now, storage }) =>
			storage === null
				? 0
				: removeOrphanedFiles(db, storage, daysBefore(now, UPLOAD_LEFTOVER_DAYS)),
	},
];

export type { RetentionRule };
export { RETENTION_RULES };
