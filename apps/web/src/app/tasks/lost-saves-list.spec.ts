import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { type LostSave, LostSaves } from '#/tasks/lost-saves';
import { LostSavesComponent } from '#/tasks/lost-saves-list';
import { textOf } from '#/tasks/testing/my-pages-harness';

const entry = (account: string, name: string): LostSave => ({
	account,
	code: 'forbidden',
	field: 'Erledigt',
	name,
	text: '',
});

const text = (fixture: Readonly<{ nativeElement: unknown }>): string =>
	fixture.nativeElement instanceof Element ? textOf(fixture.nativeElement) : '';

async function show(): Promise<ComponentFixture<LostSavesComponent>> {
	const fixture = TestBed.createComponent(LostSavesComponent);
	await fixture.whenStable();
	return fixture;
}

/** @returns Whether the browser would ask before it leaves the page. */
function asks(): boolean {
	const event = new Event('beforeunload', { cancelable: true });
	globalThis.dispatchEvent(event);
	return event.defaultPrevented;
}

describe(LostSavesComponent, () => {
	let session: FakeSession;

	beforeEach(() => {
		session = new FakeSession(BOARD_ME);
		TestBed.configureTestingModule({
			providers: [{ provide: SessionStore, useValue: session }],
		});
	});

	it('asks before the page is left until the owner has seen everything, also signed out', async () => {
		TestBed.inject(LostSaves).add(entry(BOARD_ME.id, 'Rinne'));
		session.set(null);
		await show();
		const signedOut = asks();
		session.set(ADMIN_ME);
		await show();
		const other = asks();
		session.set(BOARD_ME);
		await show();

		expect([signedOut, other, asks()]).toStrictEqual([true, true, false]);
	});

	it('does not show again what was seen before the person signed out', async () => {
		TestBed.inject(LostSaves).add(entry(BOARD_ME.id, 'Rinne'));
		const before = await show();

		expect(text(before)).toContain('Rinne');

		session.set(null);
		await before.whenStable();
		before.destroy();
		session.set(BOARD_ME);

		expect(text(await show())).toBe('');
	});

	it.each([
		{ about: '„Rinne“', unnamed: false },
		{ about: '„Dateien“', unnamed: true },
	])('does not claim that an unclear file is lost: $about', async ({ about, unnamed }) => {
		TestBed.inject(LostSaves).add({
			...entry(BOARD_ME.id, 'Rinne'),
			field: 'Dateien',
			reason: 'tasks.attachments.unclear',
			text: 'Angebot.pdf',
			unclear: true,
		});
		const fixture = TestBed.createComponent(LostSavesComponent);
		fixture.componentRef.setInput('unnamed', unnamed);
		await fixture.whenStable();

		expect(text(fixture)).toContain(`${about}: Es ist unklar, ob die Datei angehängt ist.`);
		expect(text(fixture)).toContain('Angebot.pdf');
		expect(text(fixture)).not.toContain('nicht gespeichert');
	});

	it.each([
		{ named: false, taskVisible: false, unnamed: false },
		{ named: true, taskVisible: true, unnamed: false },
		{ named: false, taskVisible: true, unnamed: true },
	])('names the task only while it can be seen: $taskVisible, $unnamed', async (row) => {
		TestBed.inject(LostSaves).add({
			...entry(BOARD_ME.id, 'Rinne'),
			code: 'not_found',
			taskVisible: row.taskVisible,
		});
		const fixture = TestBed.createComponent(LostSavesComponent);
		fixture.componentRef.setInput('unnamed', row.unnamed);
		await fixture.whenStable();

		expect(text(fixture)).toContain('Erledigt: nicht gespeichert.');
		expect(text(fixture).includes('Rinne')).toBe(row.named);
	});

	it('keeps what its owner has not seen', async () => {
		TestBed.inject(LostSaves).add(entry(ADMIN_ME.id, 'Hecke'));
		const before = await show();

		expect(text(before)).toBe('');

		before.destroy();
		session.set(ADMIN_ME);

		expect(text(await show())).toContain('Hecke');
	});
});
