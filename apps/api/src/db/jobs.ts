import { and, eq, lte } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { jobLeases, jobRuns } from '#/db/schema';

const MINUTE_MS = 60_000;

/** Where a run came from: a request, or the scheduler in this process. */
export type JobTrigger = (typeof jobRuns.$inferSelect)['trigger'];

/** Longer than the longest run of a Vercel Function (800 seconds). */
export const JOB_LEASE_MINUTES = 15;

/**
 * Takes the lease of a job, in one statement: free, or left by a run that was cut off.
 *
 * @param db - The database.
 * @param job - The job.
 * @param holder - The id of this run.
 * @param now - The time.
 * @returns Whether this run has the lease now.
 */
// oxlint-disable-next-line max-params -- four plain values, all needed
export async function tryTakeLease(
	db: Db,
	job: string,
	holder: string,
	now: Readonly<Date>,
): Promise<boolean> {
	const expiresAt = new Date(now.getTime() + JOB_LEASE_MINUTES * MINUTE_MS);
	const rows = await db
		.insert(jobLeases)
		.values({ expiresAt, holder, job })
		.onConflictDoUpdate({
			set: { expiresAt, holder },
			setWhere: lte(jobLeases.expiresAt, new Date(now)),
			target: jobLeases.job,
		})
		.returning({ holder: jobLeases.holder });
	return rows.length > 0;
}

/**
 * Gives the lease back, if this run still holds it.
 *
 * @param db - The database.
 * @param job - The job.
 * @param holder - The id of this run.
 * @param now - The time.
 */
// oxlint-disable-next-line max-params -- as above
export async function releaseLease(
	db: Db,
	job: string,
	holder: string,
	now: Readonly<Date>,
): Promise<void> {
	await db
		.update(jobLeases)
		.set({ expiresAt: new Date(now) })
		.where(and(eq(jobLeases.job, job), eq(jobLeases.holder, holder)));
}

/**
 * Records that a run started.
 *
 * @param db - The database.
 * @param run - The run.
 * @param run.job - The job.
 * @param run.trigger - Where the run came from.
 * @param run.startedAt - The time.
 * @returns The id of the run.
 */
export async function recordStart(
	db: Db,
	run: {
		readonly job: string;
		readonly trigger: JobTrigger;
		readonly startedAt: Readonly<Date>;
	},
): Promise<bigint> {
	const [{ id }] = await db
		.insert(jobRuns)
		.values({ job: run.job, startedAt: new Date(run.startedAt), trigger: run.trigger })
		.returning({ id: jobRuns.id });
	return id;
}

/**
 * Records how a run ended.
 *
 * @param db - The database.
 * @param id - The id of the run.
 * @param end - The end.
 * @param end.counts - What the job did.
 * @param end.finishedAt - The time.
 * @param end.status - How it ended.
 */
export async function recordEnd(
	db: Db,
	id: bigint,
	end: {
		readonly counts: Readonly<Record<string, number>>;
		readonly finishedAt: Readonly<Date>;
		readonly status: 'failed' | 'succeeded';
	},
): Promise<void> {
	await db
		.update(jobRuns)
		.set({ counts: end.counts, finishedAt: new Date(end.finishedAt), status: end.status })
		.where(eq(jobRuns.id, id));
}
