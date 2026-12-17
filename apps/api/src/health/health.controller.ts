import { setTimeout as delay } from 'node:timers/promises';

import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { API_PATHS, type HealthResponse } from '@wegweiser/shared';
import type { Response } from 'express';

import { Public } from '#/auth/decorators';
import { APP_CONFIG, type AppConfig } from '#/config';
import { DB, type Db } from '#/db/client';
import { pingDb } from '#/db/ping';

/** A database that does not answer within this time counts as failed. */
const DB_TIMEOUT_MS = 3000;

async function pingWithTimeout(db: Db): Promise<boolean> {
	const timer = new AbortController();
	try {
		return await Promise.race([pingDb(db), delay(DB_TIMEOUT_MS, false, { signal: timer.signal })]);
	} finally {
		timer.abort();
	}
}

@Controller()
export class HealthController {
	public constructor(
		@Inject(DB) private readonly db: Db,
		@Inject(APP_CONFIG) private readonly config: AppConfig,
	) {}

	// Public: Docker, the deploy checks and monitoring call it without a session.
	@Public()
	// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
	@Get(API_PATHS.health.replace(/^\/api\//u, ''))
	public async health(@Res({ passthrough: true }) res: Response): Promise<HealthResponse> {
		const dbOk = await pingWithTimeout(this.db);
		res.status(dbOk ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
		return {
			db: dbOk ? 'ok' : 'error',
			status: dbOk ? 'ok' : 'degraded',
			version: this.config.appVersion,
		};
	}
}
