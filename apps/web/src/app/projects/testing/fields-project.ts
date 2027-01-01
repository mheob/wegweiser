/* oxlint-disable typescript/prefer-readonly-parameter-types -- test data is mutable */
import {
	type ListedTask,
	type ListField,
	type ListValue,
	MAX_CENTS,
	type ProjectDetail,
	type SubtaskValues,
} from '@wegweiser/shared';

import { BOARD_ME } from '#/auth/testing/example-people';
import { EXAMPLE_PROJECT, TASKS } from '#/projects/testing/example-project';
import { FIELDS, valueOf } from '#/tasks/testing/example-fields';
import { memoryStorage } from '#/tasks/testing/memory-storage';

/** Cents. */
const AMOUNTS = { large: 123_456, middle: 99_900, small: -500 } as const;

/** What the tasks of the example have in the fields; the lawn has nothing. */
const VALUES: Readonly<Record<string, readonly ListValue[]>> = {
	[TASKS.contractor]: [
		valueOf.text('Garten'),
		valueOf.amount(AMOUNTS.middle),
		valueOf.number('9'),
		valueOf.date('2027-02-01'),
		valueOf.choice('o-open'),
		valueOf.person('p-erika', 'Erika Beispiel'),
		valueOf.provider('c-roof', 'Beispiel Dachbau'),
	],
	[TASKS.gutter]: [
		valueOf.text('Dach'),
		valueOf.amount(AMOUNTS.large),
		valueOf.number('10.5'),
		valueOf.date('2027-03-01'),
		valueOf.choice('o-ordered'),
		valueOf.person('p-max', 'Max Muster'),
		valueOf.provider('c-garden', 'Muster Gartenbau'),
	],
	[TASKS.hedge]: [
		valueOf.text('Vorgarten'),
		valueOf.amount(AMOUNTS.small),
		valueOf.number('9.25'),
		valueOf.date('2026-12-01'),
		valueOf.choice('o-open'),
		valueOf.person('p-anna', 'Anna Beispiel'),
		{
			field: FIELDS.provider.id,
			type: 'provider',
			value: { archived: true, company: 'Alte Gärtnerei', id: 'c-archived' },
		},
	],
};

const withValues = (task: ListedTask, values: readonly ListValue[]): ListedTask => ({
	...task,
	values: [...values],
});

/**
 * @param fields - The fields the project has.
 * @returns The example with them, and the values of its tasks in them.
 */
function projectWith(...fields: readonly ListField[]): ProjectDetail {
	const ids = new Set(fields.map(({ id }) => id));
	return {
		...EXAMPLE_PROJECT,
		fields: [...fields],
		tasks: EXAMPLE_PROJECT.tasks.map((task) =>
			withValues(
				task,
				(VALUES[task.id] ?? []).filter(({ field }) => ids.has(field)),
			),
		),
	};
}

/** One field of each type. */
const ALL_FIELDS: readonly ListField[] = [
	FIELDS.text,
	FIELDS.amount,
	FIELDS.number,
	FIELDS.date,
	FIELDS.choice,
	FIELDS.person,
	FIELDS.provider,
];

const LONG_TEXT = 'Treppenhausbeleuchtungserneuerungsmassnahme im Haus am Beispielweg';

/** The last of the eight fields of `wideProject`. */
const LONG_FIELD: ListField = { id: 'f-long', name: LONG_TEXT, options: [], type: 'text' };

/** As long as numbers and amounts can get. */
const LONGEST: readonly ListValue[] = [
	valueOf.number('-123456789012.123456'),
	valueOf.amount(-MAX_CENTS),
	{ field: LONG_FIELD.id, type: 'text', value: LONG_TEXT },
];

/**
 * @returns The example with eight fields, with names and values as long as people make them.
 */
function wideProject(): ProjectDetail {
	const project = projectWith(...ALL_FIELDS);
	const replaced = new Set(LONGEST.map(({ field }) => field));
	return {
		...project,
		fields: [...ALL_FIELDS, LONG_FIELD],
		tasks: project.tasks.map((task) =>
			withValues(task, [...task.values.filter(({ field }) => !replaced.has(field)), ...LONGEST]),
		),
	};
}

/** Two match "Dach", one of them is done. */
const ROOF_SUBTASKS: readonly SubtaskValues[] = [
	{
		completedAt: null,
		id: 's-ladder',
		name: 'Leiter leihen',
		values: [valueOf.text('Dachboden')],
	},
	{
		completedAt: '2027-01-04T10:00:00.000Z',
		id: 's-cut',
		name: 'Überhang am Dach schneiden',
		values: [valueOf.text('Dach')],
	},
];

const withRoof = (task: ListedTask): ListedTask =>
	task.id === TASKS.hedge ? { ...task, subtaskValues: [...ROOF_SUBTASKS] } : task;

/**
 * @returns The example with a field of each type, and the hedge with sub-tasks at the roof, where it
 *   does not lie itself.
 */
function subtasksProject(): ProjectDetail {
	const project = projectWith(...ALL_FIELDS);
	return { ...project, tasks: project.tasks.map((task) => withRoof(task)) };
}

/**
 * @param project - A project.
 * @returns The storage of a person who chose all its fields as columns before.
 */
function allColumnsChosen(project: ProjectDetail): Storage {
	const storage = memoryStorage();
	const columns = project.fields.map(({ id }) => id);
	storage.setItem(
		`wg.projectView.${BOARD_ME.id}.${project.id}`,
		JSON.stringify({ columns, sort: null }),
	);
	return storage;
}

export {
	ALL_FIELDS,
	allColumnsChosen,
	LONG_FIELD,
	LONG_TEXT,
	projectWith,
	subtasksProject,
	wideProject,
};
