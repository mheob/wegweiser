import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { MaintenanceDetail } from '@wegweiser/shared';

import { ApiCodeException } from '#/common/api-error';
import type { Db } from '#/db/client';
import { maintenanceDetail } from '#/maintenance/maintenance-views';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';

/** Answers entries in full: reading one, and every change of one or of its dates. */
@Injectable()
export class MaintenanceDetails {
	public constructor(@Inject(FILE_STORAGE) private readonly storage: FileStorage | null) {}

	/**
	 * @param db - The database, or the transaction of a change.
	 * @param entryId - The entry.
	 * @returns It as the api answers it.
	 * @throws {ApiCodeException} 404 `not_found`.
	 */
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's database, a class
	public async require(db: Db, entryId: string): Promise<MaintenanceDetail> {
		const detail = await maintenanceDetail(db, entryId);
		if (detail === null) throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
		return { ...detail, filesEnabled: this.storage !== null };
	}
}
