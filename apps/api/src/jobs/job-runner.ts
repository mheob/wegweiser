import { randomUUID } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';

import { CLOCK, type Clock } from '#/common/clock';
import { logError } from '#/common/error-log';
import { DB, type Db } from '#/db/client';
import { type JobTrigger, recordEnd, recordStart, releaseLease, tryTakeLease } from '#/db/jobs';
import type { JobName } from '#/jobs/job-registry';
import { NotificationDispatcher } from '#/notifications/notification-dispatcher';
import { RetentionService } from '#/retention/retention.service';
import { TaskReminders } from '#/tasks/task-reminders';

/** What a job did, by name. */
type JobCounts = Record<string, number>;

/** How a run ended. */
interface JobResult {
	/** `skipped`: another run of the job was at work. */
	readonly status: 'failed' | 'skipped' | 'succeeded';
	readonly counts: JobCounts;
}

/** Runs the scheduled jobs: one run of a job at a time, each one recorded in `job_runs`. */
@Injectable()
class JobRunner {
	private readonly logger = new Logger(JobRunner.name);
	private readonly handlers: Readonly<Record<JobName, () => Promise<JobCounts>>> = {
		'notifications-digest': async () => this.morning(),
		'notifications-retry': async () => ({ ...(await this.dispatcher.retry()) }),
		retention: async () => this.retention.run(),
	};

	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(NotificationDispatcher) private readonly dispatcher: NotificationDispatcher,
		@Inject(RetentionService) private readonly retention: RetentionService,
		@Inject(TaskReminders) private readonly reminders: TaskReminders,
	) {}

	/**
	 * Runs a job, unless another run of it is at work. A failure is logged and recorded.
	 *
	 * @param name - The job.
	 * @param trigger - Where the run came from.
	 * @returns How the run ended.
	 */
	public async run(name: JobName, trigger: JobTrigger): Promise<JobResult> {
		const holder = randomUUID();
		if (!(await tryTakeLease(this.db, name, holder, this.clock.now()))) {
			return { counts: {}, status: 'skipped' };
		}
		try {
			const id = await recordStart(this.db, { job: name, startedAt: this.clock.now(), trigger });
			const result = await this.handle(name);
			await recordEnd(this.db, id, { ...result, finishedAt: this.clock.now() });
			return result;
		} finally {
			await releaseLease(this.db, name, holder, this.clock.now());
		}
	}

	/**
	 * The morning run: the reminders of the day first, so that its digest holds them.
	 *
	 * @returns What happened to the digest's deliveries, and how many reminders were created.
	 * @throws {Error} When the reminders could not be created, after the digest went out.
	 */
	private async morning(): Promise<JobCounts> {
		let ids: string[] = [];
		let failure: { readonly error: unknown } | null = null;
		try {
			ids = await this.reminders.create(this.clock.now());
		} catch (error) {
			// Logged here: when the digest throws too, only its error would reach the job's log.
			logError(this.logger, 'Creating the reminders failed', error);
			failure = { error };
		}
		await this.dispatcher.sendNow(ids);
		const counts = await this.dispatcher.digest();
		if (failure !== null) throw failure.error;
		return { ...counts, reminders: ids.length };
	}

	private async handle(
		name: JobName,
	): Promise<{ counts: JobCounts; status: 'failed' | 'succeeded' }> {
		try {
			return { counts: await this.handlers[name](), status: 'succeeded' };
		} catch (error) {
			logError(this.logger, `Job ${name} failed`, error);
			return { counts: {}, status: 'failed' };
		}
	}
}

export type { JobResult };
export { JobRunner };
