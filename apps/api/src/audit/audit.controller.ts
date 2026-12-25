import { Controller, Get, Inject, Query } from '@nestjs/common';
import {
	API_PATHS,
	AUDIT_PAGE_SIZE,
	type AuditListQuery,
	type AuditListResponse,
	auditListQuerySchema,
	auditListResponseSchema,
	hasAppPermission,
} from '@wegweiser/shared';

import { AUDIT_AMOUNT_FIELDS, redactAmounts } from '#/audit/audit-actions';
import { CurrentPrincipal, RequireAppPermission } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { listPeopleAudit } from '#/db/audit';
import { DB, type Db } from '#/db/client';

@Controller()
export class AuditController {
	public constructor(@Inject(DB) private readonly db: Db) {}

	/**
	 * The history of people and their roles, newest first, one page at a time.
	 *
	 * @param principal - The signed-in admin.
	 * @param query - `before`, the mark of the page.
	 * @returns The page.
	 */
	@RequireAppPermission('users.manage')
	// The global prefix `api` (configure-app.ts) adds the first segment of the shared path.
	@Get(API_PATHS.auditPeople.replace(/^\/api\//u, ''))
	public async people(
		@CurrentPrincipal() principal: Principal,
		@Query({ schema: auditListQuerySchema }) query: Readonly<AuditListQuery>,
	): Promise<AuditListResponse> {
		const page = await listPeopleAudit(this.db, { before: query.before, limit: AUDIT_PAGE_SIZE });
		const canReadAmounts = hasAppPermission(principal.roles, 'amounts.read');
		const entries: unknown[] = [];
		for (const entry of page) {
			const data = redactAmounts(entry.data, AUDIT_AMOUNT_FIELDS[entry.action], canReadAmounts);
			entries.push({ ...entry, data });
		}
		const nextBefore = page.length === AUDIT_PAGE_SIZE ? page[AUDIT_PAGE_SIZE - 1].id : null;
		return auditListResponseSchema.parse({ entries, nextBefore });
	}
}
