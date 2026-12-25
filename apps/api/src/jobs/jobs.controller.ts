import { createHash, timingSafeEqual } from 'node:crypto';

import { Controller, Get, Headers, HttpStatus, Inject, Param } from '@nestjs/common';
import { API_PATHS } from '@wegweiser/shared';
import { z } from 'zod';

import { Public } from '#/auth/decorators';
import { ApiCodeException } from '#/common/api-error';
import { APP_CONFIG, type AppConfig } from '#/config';
import { JOBS, type JobName } from '#/jobs/job-registry';
import { type JobResult, JobRunner } from '#/jobs/job-runner';

const nameParamSchema = z.object({ name: z.string() });

/**
 * @param text - A text.
 * @returns Its SHA-256 digest: always as long as any other.
 */
function digest(text: string): Buffer {
	return createHash('sha256').update(text).digest();
}

/**
 * Compares two texts in a time that says nothing about where they differ, or how long they are.
 *
 * @param a - A text.
 * @param b - Another text.
 * @returns Whether they are equal.
 */
function isSameSecret(a: string, b: string): boolean {
	return timingSafeEqual(digest(a), digest(b));
}

/** Starts a scheduled job over HTTP. */
// Called by Vercel Cron and authenticated by CRON_SECRET instead of a session.
@Public()
// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
@Controller(API_PATHS.jobs.replace(/^\/api\//u, ''))
export class JobsController {
	public constructor(
		@Inject(APP_CONFIG) private readonly config: AppConfig,
		@Inject(JobRunner) private readonly runner: JobRunner,
	) {}

	@Get(':name')
	public async run(
		@Param({ schema: nameParamSchema }) params: z.infer<typeof nameParamSchema>,
		@Headers('authorization') authorization = '',
	): Promise<JobResult & { readonly job: JobName }> {
		this.authenticate(authorization);
		const job = JOBS.find(({ name }) => name === params.name);
		if (job === undefined) throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
		const result = await this.runner.run(job.name, 'http');
		if (result.status === 'failed') {
			throw new ApiCodeException(HttpStatus.INTERNAL_SERVER_ERROR, 'internal_error');
		}
		return { ...result, job: job.name };
	}

	/**
	 * @param authorization - The header.
	 * @throws {ApiCodeException} 404 `not_found` without a configured secret, 401 `unauthenticated`
	 *   for any other header than the secret's.
	 */
	private authenticate(authorization: string): void {
		const { cronSecret } = this.config;
		if (cronSecret === null) throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
		if (!isSameSecret(authorization, `Bearer ${cronSecret}`)) {
			throw new ApiCodeException(HttpStatus.UNAUTHORIZED, 'unauthenticated');
		}
	}
}
