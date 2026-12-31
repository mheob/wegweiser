import { updateSectionSchema } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { type Named, NamedRows } from '#/projects/named-rows';
import { SECTIONS } from '#/projects/testing/example-project';

const EXAMPLE_ROWS: readonly Named[] = [
	{ id: SECTIONS.todo, name: 'Zu erledigen' },
	{ id: SECTIONS.done, name: 'Erledigt' },
];

/**
 * Two sections for the stories of the parts of a list. Call it in a field of the story's component.
 *
 * @returns The rows. Every change of a name is refused, as it is taken.
 */
function exampleRows(): NamedRows<Named> {
	return new NamedRows<Named>({
		adderId: () => 'section-new',
		archived: () => false,
		parse: (name) => updateSectionSchema.safeParse({ name }).data?.name,
		prefix: 'section',
		rows: () => EXAMPLE_ROWS,
		texts: {
			added: 'projects.settings.sectionAdded',
			delete: 'projects.settings.deleteLabel',
			deleted: 'projects.settings.deleted',
			down: 'projects.settings.downLabel',
			name: 'projects.settings.sectionNameOf',
			save: 'projects.settings.saveLabel',
			up: 'projects.settings.upLabel',
		},
		update: async (): Promise<ApiResult> => {
			await Promise.resolve();
			return { error: 'name_taken', ok: false };
		},
	});
}

export { EXAMPLE_ROWS, exampleRows };
