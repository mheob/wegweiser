/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { registerMaintenanceTexts } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { MaintenanceDialogComponent } from '#/maintenance/maintenance-dialog';
import { exampleEntry } from '#/maintenance/testing/example-maintenance';
import { PEOPLE } from '#/maintenance/testing/fake-maintenance-api';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';

const [FIRST, SECOND] = PEOPLE;
const [PROVIDER, OTHER] = EXAMPLE_PROVIDERS;

describe(MaintenanceDialogComponent, () => {
	let fixture: ComponentFixture<MaintenanceDialogComponent>;
	let host: HTMLElement;

	beforeEach(() => {
		registerMaintenanceTexts();
		fixture = TestBed.createComponent(MaintenanceDialogComponent);
		const root: unknown = fixture.nativeElement;
		assert(root instanceof HTMLElement);
		host = root;
		document.body.append(host);
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	async function show(inputs: Readonly<Record<string, unknown>>): Promise<void> {
		for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
		await fixture.whenStable();
	}

	const ticked = (): boolean[] =>
		[...host.querySelectorAll<HTMLInputElement>('fieldset input')].map(({ checked }) => checked);

	const provider = (): HTMLSelectElement => {
		const select = host.querySelector<HTMLSelectElement>('#maintenance-provider');
		assert(select !== null);
		return select;
	};

	async function tick(index: number): Promise<void> {
		host.querySelectorAll<HTMLInputElement>('fieldset input')[index]?.click();
		await fixture.whenStable();
	}

	it('clears the tick of a person who can no longer be chosen once the list is there again', async () => {
		await show({ entry: null, people: PEOPLE });
		await tick(0);

		expect(ticked()).toStrictEqual([true, false]);

		await show({ problem: 'not_assignable' });

		// The list is not there again yet.
		expect(ticked()).toStrictEqual([true, false]);

		await show({ people: [SECOND] });

		expect(ticked()).toStrictEqual([false]);
		expect(host.textContent).toContain('Ohne Auswahl');
	});

	it('keeps those the entry has already', async () => {
		const entry = exampleEntry(1, {
			performer: 'board',
			responsible: [{ active: false, id: FIRST.id, name: FIRST.name }],
		});
		await show({ entry, people: PEOPLE });

		await show({ people: [SECOND], problem: 'not_assignable' });

		expect(ticked()).toStrictEqual([false, true]);
	});

	it('takes back a provider that can no longer be chosen', async () => {
		await show({ entry: null, providers: EXAMPLE_PROVIDERS });
		provider().value = PROVIDER.id;
		provider().dispatchEvent(new Event('change'));
		await fixture.whenStable();

		await show({ problem: 'not_assignable', providers: [OTHER] });

		expect(provider().value).toBe('');
		expect([...provider().options].map(({ value }) => value)).not.toContain(PROVIDER.id);
	});

	it('keeps the choices when the lists could not be loaded', async () => {
		await show({ entry: null, people: PEOPLE });
		await tick(0);

		await show({ listsFailed: true, people: [], problem: 'not_assignable' });
		await show({ listsFailed: false, people: PEOPLE, problem: null });

		expect(ticked()).toStrictEqual([true, false]);
	});
});
