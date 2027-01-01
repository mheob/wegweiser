/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared and map types are mutable */
import { inject, Injectable, signal } from '@angular/core';
import type { ListField } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import type { FieldSort } from '#/tasks/field-sort';

/** How a person looks at one project. Only ids, and maybe of fields that are gone. */
interface ProjectView {
	/** The fields shown as columns; null until the person chose. */
	readonly columns: readonly string[] | null;
	/** Null for the standard sort. */
	readonly sort: FieldSort | null;
}

/** A sort whose field exists. */
interface ShownSort {
	readonly field: ListField;
	readonly descending: boolean;
}

const DEFAULTS: ProjectView = { columns: null, sort: null };

/** How many fields are columns until the person chose. */
const FIRST_COLUMNS = 2;

const KEY_PREFIX = 'wg.projectView.';

const isText = (value: unknown): value is string => typeof value === 'string';

/**
 * @param stored - What the storage holds as columns.
 * @returns The ids, null when they are not valid.
 */
function columnsOf(stored: unknown): readonly string[] | null {
	return Array.isArray(stored) && stored.every((id) => isText(id)) ? stored : DEFAULTS.columns;
}

/**
 * @param stored - What the storage holds as sort.
 * @returns The sort, null when it is not valid.
 */
function sortOf(stored: unknown): FieldSort | null {
	if (typeof stored !== 'object' || stored === null) return DEFAULTS.sort;
	const field: unknown = Reflect.get(stored, 'field');
	const descending: unknown = Reflect.get(stored, 'descending');
	return isText(field) && typeof descending === 'boolean' ? { descending, field } : DEFAULTS.sort;
}

/**
 * @param stored - What the storage holds, parsed.
 * @returns The view; every part that is not valid is the default.
 */
function viewOf(stored: unknown): ProjectView {
	if (typeof stored !== 'object' || stored === null) return DEFAULTS;
	return {
		columns: columnsOf(Reflect.get(stored, 'columns')),
		sort: sortOf(Reflect.get(stored, 'sort')),
	};
}

/**
 * The columns and the sort by a field the signed-in person chose. Kept on the device for each person
 * and project; without a storage it lasts until the page closes.
 */
@Injectable({ providedIn: 'root' })
class ProjectViewSettings {
	private readonly session = inject(SessionStore);
	private readonly storage = inject(SETTINGS_STORAGE);
	/** What was chosen since the app opened, by the key of the storage. */
	private readonly chosen = signal<ReadonlyMap<string, ProjectView>>(new Map());

	/**
	 * @param projectId - A project.
	 * @returns How the signed-in person looks at it. Reads signals, so a `computed` follows it.
	 */
	public of(projectId: string): ProjectView {
		const key = this.key(projectId);
		return key === null ? DEFAULTS : (this.chosen().get(key) ?? this.read(key));
	}

	/**
	 * @param projectId - A project.
	 * @param changes - What the person changed.
	 */
	public change(projectId: string, changes: Partial<ProjectView>): void {
		const key = this.key(projectId);
		if (key === null) return;
		const next = { ...this.of(projectId), ...changes };
		this.chosen.update((all) => new Map(all).set(key, next));
		try {
			this.storage?.setItem(key, JSON.stringify(next));
		} catch {
			// Storage blocked or full: the choice still applies until the page closes.
		}
	}

	private key(projectId: string): string | null {
		const person = this.session.me()?.id;
		return person === undefined ? null : `${KEY_PREFIX}${person}.${projectId}`;
	}

	private read(key: string): ProjectView {
		try {
			return viewOf(JSON.parse(this.storage?.getItem(key) ?? 'null'));
		} catch {
			return DEFAULTS;
		}
	}
}

/**
 * @param view - How the person looks at the project.
 * @param fields - Its fields.
 * @returns Those that are columns, in the order of the project.
 */
function shownColumns(view: ProjectView, fields: readonly ListField[]): ListField[] {
	const { columns } = view;
	return columns === null
		? fields.slice(0, FIRST_COLUMNS)
		: fields.filter(({ id }) => columns.includes(id));
}

/**
 * @param view - How the person looks at the project.
 * @param fields - Its fields.
 * @returns The sort by a field; null when the standard sort applies, also because the field is gone.
 */
function shownSort(view: ProjectView, fields: readonly ListField[]): ShownSort | null {
	const { sort } = view;
	const field = fields.find(({ id }) => id === sort?.field);
	return sort === null || field === undefined ? null : { descending: sort.descending, field };
}

export type { ProjectView, ShownSort };
export { ProjectViewSettings, shownColumns, shownSort };
