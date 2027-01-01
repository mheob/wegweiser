import type { ProjectDetail } from '@wegweiser/shared';

import {
	EXAMPLE_PROJECT,
	exampleListedTask,
	SECTIONS,
	TASKS,
} from '#/projects/testing/example-project';

const LONG = 'Treppenhausfluruntergeschossbeleuchtungserneuerungsmassnahme';

/** A project whose names are long and have no spaces, for the layout of narrow screens. */
export const LONG_PROJECT: ProjectDetail = {
	...EXAMPLE_PROJECT,
	sections: [
		{ id: SECTIONS.todo, name: LONG },
		{ id: SECTIONS.progress, name: `${LONG} ${LONG}` },
	],
	tasks: [
		exampleListedTask(TASKS.gutter, LONG, {
			due: '2000-01-15',
			priority: 'high',
			responsible: [
				{
					kind: 'person',
					person: { active: false, id: TASKS.lawn, name: `${LONG} ${LONG}` },
				},
			],
			subtasks: { done: 1, total: 12 },
		}),
		exampleListedTask(TASKS.hedge, `${LONG}${LONG}`),
	],
};
