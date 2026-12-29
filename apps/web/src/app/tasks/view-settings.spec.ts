/* oxlint-disable typescript/prefer-readonly-parameter-types -- storage doubles are mutable */
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { memoryStorage } from '#/tasks/testing/memory-storage';
import { ViewSettings } from '#/tasks/view-settings';

const DEFAULTS = {
	mineDone: false,
	mineInvolved: false,
	onlyMine: false,
	show: 'open',
	sort: 'manual',
	view: 'list',
};

function setup(storage: Storage | null, session = new FakeSession(BOARD_ME)): ViewSettings {
	TestBed.resetTestingModule();
	TestBed.configureTestingModule({
		providers: [
			{ provide: SETTINGS_STORAGE, useValue: storage },
			{ provide: SessionStore, useValue: session },
		],
	});
	return TestBed.inject(ViewSettings);
}

describe(ViewSettings, () => {
	it('starts with the list in manual order, open tasks, everyone', () => {
		expect(setup(memoryStorage()).current()).toStrictEqual(DEFAULTS);
	});

	it('keeps the choice on the device, for each person on their own', () => {
		const storage = memoryStorage();
		const session = new FakeSession(BOARD_ME);
		const settings = setup(storage, session);
		settings.change({ sort: 'due' });
		settings.change({ onlyMine: true });
		settings.change({ view: 'board' });
		settings.change({ mineInvolved: true });

		expect(setup(storage).current()).toStrictEqual({
			mineDone: false,
			mineInvolved: true,
			onlyMine: true,
			show: 'open',
			sort: 'due',
			view: 'board',
		});

		session.set(ADMIN_ME);
		const other = setup(storage, session);

		expect(other.current()).toStrictEqual(DEFAULTS);
	});

	it('follows the account while the app is open', () => {
		const session = new FakeSession(BOARD_ME);
		const settings = setup(memoryStorage(), session);
		settings.change({ show: 'done' });
		session.set(ADMIN_ME);

		expect(settings.current()).toStrictEqual(DEFAULTS);

		session.set(BOARD_ME);

		expect(settings.current()).toStrictEqual({ ...DEFAULTS, show: 'done' });
	});

	it('takes the valid values of what is stored and leaves the others', () => {
		const storage = memoryStorage();
		storage.setItem(
			`wg.taskView.${BOARD_ME.id}`,
			JSON.stringify({ mineDone: 1, onlyMine: 'yes', show: 'all', sort: 'size', view: 'wall' }),
		);

		expect(setup(storage).current()).toStrictEqual({ ...DEFAULTS, show: 'all' });
	});

	it('keeps the defaults without errors when the storage is blocked or damaged', () => {
		const blocked = memoryStorage();
		blocked.getItem = () => {
			throw new Error('blocked');
		};
		blocked.setItem = () => {
			throw new Error('blocked');
		};
		const settings = setup(blocked);

		expect(settings.current()).toStrictEqual(DEFAULTS);

		settings.change({ sort: 'name' });

		expect(settings.current()).toStrictEqual({ ...DEFAULTS, sort: 'name' });
		expect(setup(null).current()).toStrictEqual(DEFAULTS);

		const damaged = memoryStorage();
		damaged.setItem(`wg.taskView.${BOARD_ME.id}`, '{');

		expect(setup(damaged).current()).toStrictEqual(DEFAULTS);
	});
});
