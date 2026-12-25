import {
	Inject,
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from '@nestjs/common';
import { Cron } from 'croner';

import { logError } from '#/common/error-log';
import { APP_CONFIG, type AppConfig } from '#/config';
import { JOBS, type JobName } from '#/jobs/job-registry';
import { JobRunner } from '#/jobs/job-runner';

/**
 * Runs the jobs in this process, for a host without its own scheduler (`SCHEDULER=internal`, the
 * Docker image). On Vercel it is off: there, Vercel Cron calls the jobs.
 */
@Injectable()
export class InternalScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
	private readonly logger = new Logger(InternalScheduler.name);
	private readonly crons = new Map<JobName, Cron>();

	public constructor(
		@Inject(APP_CONFIG) private readonly config: AppConfig,
		@Inject(JobRunner) private readonly runner: JobRunner,
	) {}

	public onApplicationBootstrap(): void {
		if (this.config.scheduler !== 'internal') return;
		for (const { name, schedule } of JOBS) {
			const options = {
				// The runner records what fails in a job; this is for a database that is down.
				catch: (error: unknown) => {
					logError(this.logger, `Job ${name} could not run`, error);
				},
				protect: true,
				timezone: 'UTC',
			};
			const cron = new Cron(schedule, options, async () => {
				await this.runner.run(name, 'internal');
			});
			this.crons.set(name, cron);
		}
	}

	public onApplicationShutdown(): void {
		for (const cron of this.crons.values()) cron.stop();
	}

	/** @returns The scheduled jobs, for the tests. */
	public scheduled(): { isStopped: boolean; name: JobName; pattern: string | undefined }[] {
		const jobs: { isStopped: boolean; name: JobName; pattern: string | undefined }[] = [];
		for (const [name, cron] of this.crons) {
			jobs.push({ isStopped: cron.isStopped(), name, pattern: cron.getPattern() });
		}
		return jobs;
	}

	/**
	 * @param name - A scheduled job.
	 * @returns When it runs next, or `null`.
	 */
	public nextRun(name: JobName): Date | null {
		return this.crons.get(name)?.nextRun() ?? null;
	}

	/**
	 * Runs a scheduled job now, as its schedule would.
	 *
	 * @param name - The job.
	 */
	public async trigger(name: JobName): Promise<void> {
		await this.crons.get(name)?.trigger();
	}
}
