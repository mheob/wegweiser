import { inject, Injectable, Injector } from '@angular/core';

import type { FileOwner } from '#/files/file-owner';
import { ProjectsApi } from '#/projects/projects-api';

/**
 * Loads what shows files again: after a change of them, and after a refusal, because the owner was
 * changed or removed meanwhile. The maintenance tells it here how, so that the tasks do not load its
 * code.
 */
@Injectable({ providedIn: 'root' })
export class FileReloads {
	/** The projects are fetched when asked for: a page of the maintenance has no use for them. */
	private readonly injector = inject(Injector);
	private readonly maintenance: (() => void)[] = [];

	/** @param reload - Loads the open entries of the maintenance again; called as long as the app lives. */
	public watchMaintenance(reload: () => void): void {
		this.maintenance.push(reload);
	}

	/** @param owner - What the files belong to. */
	public reload(owner: FileOwner): void {
		if (owner.kind === 'task') this.injector.get(ProjectsApi).reload();
		else for (const reload of this.maintenance) reload();
	}
}
