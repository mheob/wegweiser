import { type EnvironmentProviders, inject, provideAppInitializer } from '@angular/core';
import type { ProjectDetail } from '@wegweiser/shared';

import type { FieldFilter } from '#/tasks/field-filter';
import { FieldFilters } from '#/tasks/field-filters';

/**
 * @param project - A project.
 * @param filters - Its filters, by the id of the field.
 * @returns What sets them before the story shows, as if the person had done it.
 */
function provideFilters(
	project: Readonly<Pick<ProjectDetail, 'id'>>,
	filters: Readonly<Record<string, FieldFilter>>,
): EnvironmentProviders {
	return provideAppInitializer(() => {
		const all = inject(FieldFilters);
		for (const [field, filter] of Object.entries(filters)) all.set(project.id, field, filter);
	});
}

export { provideFilters };
