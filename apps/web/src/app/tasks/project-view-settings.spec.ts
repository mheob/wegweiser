/* oxlint-disable typescript/prefer-readonly-parameter-types -- storage doubles are mutable */
import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { ProjectViewSettings, shownColumns, shownSort } from '#/tasks/project-view-settings';
import { FIELDS } from '#/tasks/testing/example-fields';
import { memoryStorage } from '#/tasks/testing/memory-storage';

const DEFAULTS = { columns: null, sort: null };
const SORT = { descending: true, field: FIELDS.amount.id };

function setup(storage: Storage | null, session = new FakeSession(BOARD_ME)): ProjectViewSettings {
	TestBed.resetTestingModule();
	TestBed.configureTestingModule({
		providers: [
			{ provide: SETTINGS_STORAGE, useValue: storage },
			{ provide: SessionStore, useValue: session },
		],
	});
	return TestBed.inject(ProjectViewSettings);
}

describe(ProjectViewSettings, () => {
	it('starts without a choice', () => {
		expect(setup(memoryStorage()).of('garden')).toStrictEqual(DEFAULTS);
	});

	it('keeps the choice on the device, one change after the other', () => {
		const storage = memoryStorage();
		const settings = setup(storage);
		settings.change('garden', { sort: SORT });
		settings.change('garden', { columns: [] });

		expect(setup(storage).of('garden')).toStrictEqual({ columns: [], sort: SORT });
		expect(storage.getItem(`wg.projectView.${BOARD_ME.id}.garden`)).not.toBeNull();
	});

	it('does not mix two projects or two people', () => {
		const storage = memoryStorage();
		const session = new FakeSession(BOARD_ME);
		const settings = setup(storage, session);
		settings.change('garden', { sort: SORT });

		expect(settings.of('roof')).toStrictEqual(DEFAULTS);

		session.set(ADMIN_ME);

		expect(settings.of('garden')).toStrictEqual(DEFAULTS);

		session.set(BOARD_ME);

		expect(settings.of('garden')).toStrictEqual({ columns: null, sort: SORT });
	});

	it('keeps nothing while nobody is signed in', () => {
		const storage = memoryStorage();
		const settings = setup(storage, new FakeSession(null));
		settings.change('garden', { sort: SORT });

		expect(settings.of('garden')).toStrictEqual(DEFAULTS);
		expect(storage).toHaveLength(0);
	});

	it('updates a computed that reads it', () => {
		const settings = setup(memoryStorage());
		const columns = computed(() => settings.of('garden').columns);

		expect(columns()).toBeNull();

		settings.change('garden', { columns: [FIELDS.text.id] });

		expect(columns()).toStrictEqual([FIELDS.text.id]);
	});

	it.each([
		{ name: 'no object', stored: '"amount"', want: DEFAULTS },
		{ name: 'no JSON', stored: '{', want: DEFAULTS },
		{
			name: 'invalid columns',
			stored: JSON.stringify({ columns: ['a', 1], sort: SORT }),
			want: { columns: null, sort: SORT },
		},
		{
			name: 'a sort without a direction',
			stored: JSON.stringify({ columns: ['a'], sort: { field: 'a' } }),
			want: { columns: ['a'], sort: null },
		},
		{
			name: 'a sort without a field',
			stored: JSON.stringify({ columns: ['a'], sort: { descending: true, field: 1 } }),
			want: { columns: ['a'], sort: null },
		},
	])('takes the valid parts of what is stored: $name', ({ stored, want }) => {
		const storage = memoryStorage();
		storage.setItem(`wg.projectView.${BOARD_ME.id}.garden`, stored);

		expect(setup(storage).of('garden')).toStrictEqual(want);
	});

	it('keeps the choice until the page closes when the storage is blocked', () => {
		const blocked = memoryStorage();
		blocked.getItem = () => {
			throw new Error('blocked');
		};
		blocked.setItem = () => {
			throw new Error('blocked');
		};

		for (const storage of [blocked, null]) {
			const settings = setup(storage);

			expect(settings.of('garden')).toStrictEqual(DEFAULTS);

			settings.change('garden', { sort: SORT });

			expect(settings.of('garden')).toStrictEqual({ columns: null, sort: SORT });
		}
	});
});

describe(shownColumns, () => {
	const fields = [FIELDS.text, FIELDS.amount, FIELDS.date];

	it('shows the first two fields until something is chosen', () => {
		expect(shownColumns(DEFAULTS, fields)).toStrictEqual([FIELDS.text, FIELDS.amount]);
		expect(shownColumns(DEFAULTS, [])).toStrictEqual([]);
	});

	it('shows the chosen ones in the order of the project, also none', () => {
		const columns = [FIELDS.date.id, 'f-deleted', FIELDS.text.id];

		expect(shownColumns({ columns, sort: null }, fields)).toStrictEqual([FIELDS.text, FIELDS.date]);
		expect(shownColumns({ columns: [], sort: null }, fields)).toStrictEqual([]);
	});
});

describe(shownSort, () => {
	it('is the chosen sort with its field', () => {
		expect(shownSort({ columns: null, sort: SORT }, [FIELDS.text, FIELDS.amount])).toStrictEqual({
			descending: true,
			field: FIELDS.amount,
		});
	});

	it('falls back to the standard sort without a choice and for an unknown field', () => {
		expect(shownSort(DEFAULTS, [FIELDS.text])).toBeNull();
		expect(shownSort({ columns: null, sort: SORT }, [FIELDS.text])).toBeNull();
	});
});
