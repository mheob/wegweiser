/* oxlint-disable typescript/prefer-readonly-parameter-types -- the router and map types are mutable */
import { computed, inject, Injectable, signal } from '@angular/core';

import { SessionStore } from '#/auth/session-store';
import { SETTINGS_STORAGE } from '#/settings/settings-store';

const SORTS = ['manual', 'due', 'priority', 'name'] as const;
type TaskSort = (typeof SORTS)[number];

const SHOWS = ['open', 'done', 'all'] as const;
type TaskShow = (typeof SHOWS)[number];

const VIEWS = ['list', 'board'] as const;
type TaskView = (typeof VIEWS)[number];

interface TaskViewSettings {
	/** How a project shows its tasks. */
	readonly view: TaskView;
	readonly sort: TaskSort;
	readonly show: TaskShow;
	readonly onlyMine: boolean;
	/** Whether "my tasks" adds the done ones. */
	readonly mineDone: boolean;
	/** Whether "my tasks" adds those the person is involved in. */
	readonly mineInvolved: boolean;
}

const DEFAULTS: TaskViewSettings = {
	mineDone: false,
	mineInvolved: false,
	onlyMine: false,
	show: 'open',
	sort: 'manual',
	view: 'list',
};

const KEY_PREFIX = 'wg.taskView.';

/**
 * @param stored - What the storage holds, parsed.
 * @returns The settings; every value that is not valid is the default.
 */
function settingsOf(stored: unknown): TaskViewSettings {
	if (typeof stored !== 'object' || stored === null) return DEFAULTS;
	const sort: unknown = Reflect.get(stored, 'sort');
	const show: unknown = Reflect.get(stored, 'show');
	const view: unknown = Reflect.get(stored, 'view');
	const flag = (name: 'mineDone' | 'mineInvolved' | 'onlyMine'): boolean => {
		const value: unknown = Reflect.get(stored, name);
		return typeof value === 'boolean' ? value : DEFAULTS[name];
	};
	return {
		mineDone: flag('mineDone'),
		mineInvolved: flag('mineInvolved'),
		onlyMine: flag('onlyMine'),
		show: SHOWS.find((value) => value === show) ?? DEFAULTS.show,
		sort: SORTS.find((value) => value === sort) ?? DEFAULTS.sort,
		view: VIEWS.find((value) => value === view) ?? DEFAULTS.view,
	};
}

/**
 * How the signed-in person looks at tasks: list or board, order and filter. Kept on the device for each person
 * on their own; without a storage it lasts until the page closes.
 */
@Injectable({ providedIn: 'root' })
class ViewSettings {
	private readonly session = inject(SessionStore);
	private readonly storage = inject(SETTINGS_STORAGE);
	/** What was chosen since the app opened, by person. */
	private readonly chosen = signal<ReadonlyMap<string, TaskViewSettings>>(new Map());

	public readonly current = computed<TaskViewSettings>(() => {
		const person = this.session.me()?.id;
		if (person === undefined) return DEFAULTS;
		return this.chosen().get(person) ?? this.read(person);
	});

	/**
	 * @param changes - The settings the person changed.
	 */
	public change(changes: Partial<TaskViewSettings>): void {
		const person = this.session.me()?.id;
		if (person === undefined) return;
		const next = { ...this.current(), ...changes };
		this.chosen.update((all: ReadonlyMap<string, TaskViewSettings>) =>
			new Map(all).set(person, next),
		);
		try {
			this.storage?.setItem(`${KEY_PREFIX}${person}`, JSON.stringify(next));
		} catch {
			// Storage blocked or full: the choice still applies until the page closes.
		}
	}

	private read(person: string): TaskViewSettings {
		try {
			return settingsOf(JSON.parse(this.storage?.getItem(`${KEY_PREFIX}${person}`) ?? 'null'));
		} catch {
			return DEFAULTS;
		}
	}
}

export { SHOWS, SORTS, VIEWS, ViewSettings };
export type { TaskShow, TaskSort, TaskView, TaskViewSettings };
