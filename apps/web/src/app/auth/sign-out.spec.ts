import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { PendingWork } from '#/auth/pending-work';
import { SessionStore } from '#/auth/session-store';
import { SignOut } from '#/auth/sign-out';
import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';

describe(SignOut, () => {
	beforeEach(() => {
		TestBed.configureTestingModule({ providers: [provideFakeSession(BOARD_ME)] });
	});

	it('signs out at once when nothing is on its way', async () => {
		const out = vi.spyOn(TestBed.inject(SessionStore), 'signOut');
		TestBed.inject(PendingWork).watch(() => false);
		const service = TestBed.inject(SignOut);

		await service.request();

		expect(out).toHaveBeenCalledOnce();
		expect(service.asking()).toBe(false);
	});

	it('asks first while something is sending, and stays signed in on no', async () => {
		const out = vi.spyOn(TestBed.inject(SessionStore), 'signOut');
		TestBed.inject(PendingWork).watch(() => true);
		const service = TestBed.inject(SignOut);

		await service.request();

		expect(service.asking()).toBe(true);

		service.dismiss();

		expect(service.asking()).toBe(false);
		expect(out).not.toHaveBeenCalled();
	});

	it('signs out on yes', async () => {
		const out = vi.spyOn(TestBed.inject(SessionStore), 'signOut');
		TestBed.inject(PendingWork).watch(() => true);
		const service = TestBed.inject(SignOut);
		await service.request();

		await service.confirm();

		expect(service.asking()).toBe(false);
		expect(out).toHaveBeenCalledOnce();
	});
});
