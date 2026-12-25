import { AUTO_ANONYMIZE_REASON } from '@wegweiser/shared';

import type { Db } from '#/db/client';
import {
	deleteDigestClaims,
	deleteExpiredSignInData,
	deleteInvitations,
	deleteJobRuns,
	deleteNotifications,
	peopleToAnonymize,
} from '#/db/retention';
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

/** What a rule works with. */
interface RetentionContext {
	readonly db: Db;
	readonly now: Readonly<Date>;
	readonly users: Pick<UsersService, 'anonymize'>;
}

/** One kind of data and how long it is kept. */
interface RetentionRule {
	readonly name: string;
	/** @returns How many rows it deleted or changed. */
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
 * @param years - A number of calendar years.
 * @returns That long before.
 */
function yearsBefore(now: Readonly<Date>, years: number): Date {
	const date = new Date(now);
	date.setUTCFullYear(date.getUTCFullYear() - years);
	return date;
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
			const before = yearsBefore(now, DEACTIVATED_YEARS);
			const ids = await peopleToAnonymize(db, before, PEOPLE_PER_RUN);
			for (const id of ids) {
				// One transaction per person, one after another.
				// oxlint-disable-next-line no-await-in-loop -- see above
				await users.anonymize(null, id, AUTO_ANONYMIZE_REASON);
			}
			return ids.length;
		},
	},
];

export type { RetentionRule };
export { RETENTION_RULES };
