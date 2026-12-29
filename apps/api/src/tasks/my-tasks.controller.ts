import { Controller, Get, Inject, Query } from '@nestjs/common';
import {
	API_PATHS,
	type MyTasksQuery,
	type MyTasksResponse,
	myTasksQuerySchema,
} from '@wegweiser/shared';

import { CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { DB, type Db } from '#/db/client';
import { listMyTasks } from '#/tasks/my-tasks';

/**
 * The tasks of the signed-in person across all projects. No route needs an app permission:
 * `listMyTasks` leaves out every project without a level of the person.
 */
@Controller()
export class MyTasksController {
	public constructor(@Inject(DB) private readonly db: Db) {}

	// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
	@Get(API_PATHS.myTasks.replace(/^\/api\//u, ''))
	public async list(
		@CurrentPrincipal() principal: Principal,
		@Query({ schema: myTasksQuerySchema }) query: Readonly<MyTasksQuery>,
	): Promise<MyTasksResponse> {
		return {
			tasks: await listMyTasks(this.db, principal, {
				done: query.done === 'true',
				involved: query.involved === 'true',
			}),
		};
	}
}
