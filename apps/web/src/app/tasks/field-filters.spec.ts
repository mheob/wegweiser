import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import type { FieldFilter } from '#/tasks/field-filter';
import { FieldFilters } from '#/tasks/field-filters';

const EMPTY: FieldFilter = { kind: 'empty' };
const TEXT: FieldFilter = { kind: 'contains', text: 'Keller' };

function setup(session = new FakeSession(BOARD_ME)): FieldFilters {
	TestBed.configureTestingModule({ providers: [{ provide: SessionStore, useValue: session }] });
	const filters = TestBed.inject(FieldFilters);
	TestBed.tick();
	return filters;
}

describe(FieldFilters, () => {
	it('keeps one filter per field, for each project on its own', () => {
		const filters = setup();
		filters.set('garden', 'place', EMPTY);
		filters.set('garden', 'place', TEXT);
		filters.set('garden', 'costs', EMPTY);
		filters.set('roof', 'place', EMPTY);

		expect([...filters.of('garden')]).toStrictEqual([
			['place', TEXT],
			['costs', EMPTY],
		]);
		expect([...filters.of('roof')]).toStrictEqual([['place', EMPTY]]);
		expect(filters.of('cellar').size).toBe(0);
	});

	it('removes one filter, or all of a project', () => {
		const filters = setup();
		filters.set('garden', 'place', TEXT);
		filters.set('garden', 'costs', EMPTY);
		filters.set('roof', 'place', EMPTY);
		filters.set('garden', 'place', null);

		expect([...filters.of('garden')]).toStrictEqual([['costs', EMPTY]]);

		filters.clear('garden');

		expect(filters.of('garden').size).toBe(0);
		expect(filters.of('roof').size).toBe(1);
	});

	it('updates a computed that reads it', () => {
		const filters = setup();
		const count = computed(() => filters.of('garden').size);

		expect(count()).toBe(0);

		filters.set('garden', 'place', TEXT);

		expect(count()).toBe(1);
	});

	it.each([
		{ between: null, name: 'signing out' },
		{ between: ADMIN_ME, name: 'another person' },
	])('forgets them after $name, also for the same person again', ({ between }) => {
		const session = new FakeSession(BOARD_ME);
		const filters = setup(session);
		filters.set('garden', 'place', TEXT);
		session.set(between);

		// At once, before any effect ran.
		expect(filters.of('garden').size).toBe(0);

		TestBed.tick();
		session.set(BOARD_ME);
		TestBed.tick();

		expect(filters.of('garden').size).toBe(0);
	});

	it('keeps them when the same person is loaded again', () => {
		const session = new FakeSession(BOARD_ME);
		const filters = setup(session);
		filters.set('garden', 'place', TEXT);
		session.set({ ...BOARD_ME, name: 'Erika Muster' });
		TestBed.tick();

		expect(filters.of('garden').size).toBe(1);
	});

	it('keeps nothing while nobody is signed in', () => {
		const filters = setup(new FakeSession(null));
		filters.set('garden', 'place', TEXT);

		expect(filters.of('garden').size).toBe(0);
	});
});
