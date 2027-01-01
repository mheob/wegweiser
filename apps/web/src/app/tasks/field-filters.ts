/* oxlint-disable typescript/prefer-readonly-parameter-types -- the map and shared types are mutable */
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { ProjectDetail } from '@wegweiser/shared';

import { SessionStore } from '#/auth/session-store';
import { activeFilters, type FieldFilter, type Filters } from '#/tasks/field-filter';

interface Kept {
	/** Whose filters they are, null for nobody. */
	readonly person: string | null;
	/** By the id of the project. */
	readonly projects: ReadonlyMap<string, Filters>;
}

const NONE: Filters = new Map();

/**
 * The filters by field the signed-in person set in each project. In memory only, so nobody misses
 * tasks because of a filter from last week; they also end with the account.
 */
@Injectable({ providedIn: 'root' })
class FieldFilters {
	private readonly session = inject(SessionStore);
	private readonly person = computed(() => this.session.me()?.id ?? null);
	private readonly kept = signal<Kept>({ person: null, projects: new Map() });

	public constructor() {
		// Forgotten even when nobody reads them meanwhile: the same person may sign in again.
		effect(() => {
			const person = this.person();
			untracked(() => {
				if (this.kept().person !== person) this.kept.set({ person, projects: new Map() });
			});
		});
	}

	/**
	 * @param projectId - A project.
	 * @returns The filters set there by field, in the order they were set. Reads signals, so a
	 *   `computed` follows it.
	 */
	public of(projectId: string): Filters {
		return this.own().get(projectId) ?? NONE;
	}

	/**
	 * @param project - A loaded project.
	 * @param project.fields - Its fields.
	 * @param project.id - Its id.
	 * @returns The filters that apply to its tasks. Whatever shows, counts or names them uses these.
	 */
	public active({ fields, id }: ProjectDetail): Filters {
		return activeFilters(this.of(id), fields, this.session.can('providers.manage'));
	}

	/**
	 * @param projectId - A project.
	 * @param fieldId - One of its fields.
	 * @param filter - Its filter, null to remove it.
	 */
	public set(projectId: string, fieldId: string, filter: FieldFilter | null): void {
		const filters = new Map(this.of(projectId));
		if (filter === null) filters.delete(fieldId);
		else filters.set(fieldId, filter);
		this.put(projectId, filters);
	}

	/** @param projectId - The project whose filters all end. */
	public clear(projectId: string): void {
		this.put(projectId, NONE);
	}

	/** @returns The filters of the signed-in person; the effect may not have run yet. */
	private own(): Kept['projects'] {
		const { person, projects } = this.kept();
		return person === this.person() ? projects : new Map();
	}

	private put(projectId: string, filters: Filters): void {
		const person = this.person();
		if (person === null) return;
		this.kept.set({ person, projects: new Map(this.own()).set(projectId, filters) });
	}
}

export { FieldFilters };
