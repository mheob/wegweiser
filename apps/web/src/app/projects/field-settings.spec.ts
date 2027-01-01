/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { provideHttpClient } from '@angular/common/http';
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest,
} from '@angular/common/http/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
	type ApiErrorCode,
	API_PATHS,
	germanTranslator as t,
	type ProjectDetail,
	type ProjectField,
	registerProjectSettingsTexts,
} from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import {
	EXAMPLE_FIELDS,
	FIELDS,
	FIELDS_WITHOUT_AMOUNTS,
	OPTIONS,
} from '#/fields/testing/example-fields';
import { FieldSettingsComponent } from '#/projects/field-settings';
import { ProjectsApi } from '#/projects/projects-api';
import { EXAMPLE_PROJECT } from '#/projects/testing/example-project';
import { settled } from '#/tasks/testing/settled';

const URL = `${API_PATHS.projects}/${EXAMPLE_PROJECT.id}/fields`;
const MANAGED: ProjectDetail = { ...EXAMPLE_PROJECT, level: 'manage' };
const NO_CONTENT = { status: 204, statusText: 'No Content' };

const fieldUrl = (id: string): string => `${API_PATHS.fields}/${id}`;
const optionUrl = (id: string): string => `${API_PATHS.fieldOptions}/${id}`;

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	this.open = false;
	this.dispatchEvent(new Event('close'));
}

/**
 * @param id - A field.
 * @param used - On how many tasks it has a value now.
 * @returns The example fields with that number.
 */
function withUsed(id: string, used: number): ProjectField[] {
	return EXAMPLE_FIELDS.map((field) => (field.id === id ? { ...field, used } : field));
}

/**
 * @param used - On how many tasks every option is chosen by now.
 * @returns The example fields with that number.
 */
function optionsUsed(used: number): ProjectField[] {
	return EXAMPLE_FIELDS.map((entry) => ({
		...entry,
		options: entry.options.map((option) => ({ ...option, used })),
	}));
}

/**
 * @param name - A field.
 * @returns What the page says when it is gone.
 */
function gone(name: string): string {
	return t('projects.settings.refused', { name, reason: t('projects.problem.notFound') });
}

function without(id: string): ProjectField[] {
	return EXAMPLE_FIELDS.filter((field) => field.id !== id);
}

/** Lets changes reach the page and the requests leave. */
async function turn(): Promise<void> {
	await settled();
	TestBed.tick();
	await settled();
	TestBed.tick();
}

describe(FieldSettingsComponent, () => {
	let http: HttpTestingController;
	let fixture: ComponentFixture<FieldSettingsComponent>;
	let host: HTMLElement;

	beforeEach(() => {
		registerProjectSettingsTexts();
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([]),
				{ provide: SessionStore, useValue: new FakeSession(ADMIN_ME) },
			],
		});
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	/** @returns The loads of the fields that wait; they leave the queue. */
	function takeLoads(): TestRequest[] {
		return http.match(({ method, url }) => method === 'GET' && url === URL);
	}

	/** @param fields - What every load that waits answers. */
	async function answer(fields: readonly ProjectField[] = EXAMPLE_FIELDS): Promise<void> {
		for (let round = 0; round < 2; round += 1) {
			// oxlint-disable-next-line eslint/no-await-in-loop -- one round after the other
			await turn();
			for (const request of http.match(API_PATHS.projects)) request.flush({ projects: [] });
			for (const request of takeLoads()) request.flush({ fields });
		}
		await turn();
	}

	async function open(
		fields: readonly ProjectField[] = EXAMPLE_FIELDS,
		project: ProjectDetail = MANAGED,
	): Promise<void> {
		fixture = TestBed.createComponent(FieldSettingsComponent);
		fixture.componentRef.setInput('project', project);
		const root: unknown = fixture.nativeElement;
		assert(root instanceof HTMLElement);
		host = root;
		document.body.append(host);
		await answer(fields);
	}

	/** @param fields - What the server has after a change elsewhere. */
	async function reload(fields: readonly ProjectField[]): Promise<void> {
		TestBed.inject(ProjectsApi).reload();
		await answer(fields);
	}

	function element(selector: string): HTMLElement {
		const found = host.querySelector<HTMLElement>(selector);
		assert(found, selector);
		return found;
	}

	function field(selector: string): HTMLInputElement {
		const found = element(selector);
		assert(found instanceof HTMLInputElement);
		return found;
	}

	/**
	 * @param selector - An element.
	 * @returns The text that describes it for a screen reader.
	 */
	function described(selector: string): string {
		return element(
			`#${element(selector).getAttribute('aria-describedby') ?? ''}`,
		).textContent.trim();
	}

	async function click(selector: string): Promise<void> {
		element(selector).click();
		await turn();
	}

	async function type(selector: string, value: string): Promise<void> {
		const input = field(selector);
		input.value = value;
		input.dispatchEvent(new Event('input'));
		await turn();
	}

	async function pickType(value: string): Promise<void> {
		const select = element('#field-new-type');
		assert(select instanceof HTMLSelectElement);
		select.value = value;
		select.dispatchEvent(new Event('change'));
		await turn();
	}

	async function submit(selector: string): Promise<void> {
		element(selector).closest('form')?.requestSubmit();
		await turn();
	}

	async function agree(url: string, method: string): Promise<void> {
		http.expectOne({ method, url }).flush(null, NO_CONTENT);
		await turn();
	}

	async function refuse(url: string, method: string, error: ApiErrorCode): Promise<void> {
		http.expectOne({ method, url }).flush({ error }, { status: 409, statusText: 'No' });
		await turn();
	}

	function names(prefix = 'field'): string[] {
		return [...host.querySelectorAll<HTMLInputElement>(`input[id^="${prefix}-name-"]`)].map(
			({ value }) => value,
		);
	}

	it('shows every field with its type as a word, and the options of a choice', async () => {
		await open();

		expect(names()).toStrictEqual(EXAMPLE_FIELDS.map(({ name }) => name));
		expect(names('option')).toStrictEqual(['Keller', 'Treppenhaus', 'Dachboden']);
		expect(host.querySelectorAll('app-field-options')).toHaveLength(1);

		for (const [id, word] of [
			[FIELDS.reference, 'Text'],
			[FIELDS.meter, 'Zahl'],
			[FIELDS.cost, 'Betrag'],
			[FIELDS.inspection, 'Datum'],
			[FIELDS.place, 'Auswahl'],
			[FIELDS.contact, 'Person'],
			[FIELDS.company, 'Dienstleister'],
		] as const) {
			expect(described(`#field-name-${id}`)).toBe(`Typ: ${word}`);
		}
	});

	it('adds a field with a name and a type', async () => {
		await open([]);
		await type('#field-new', ' Kosten ');
		await pickType('amount');
		await submit('#field-new');
		const request = http.expectOne({ method: 'POST', url: URL });

		expect(request.request.body).toStrictEqual({ name: 'Kosten', type: 'amount' });

		request.flush({ id: FIELDS.cost }, { status: 201, statusText: 'Created' });
		await answer(EXAMPLE_FIELDS.slice(2, 3));

		expect(names()).toStrictEqual(['Kosten']);
		expect(field('#field-new').value).toBe('');
		// The next field does not take over the type, which could never be changed.
		expect(element('#field-new-type')).toHaveProperty('value', '');
		expect(element('[role="status"]').textContent).toContain('Kosten');
	});

	it('asks for the type before it sends anything', async () => {
		await open();
		await type('#field-new', 'Kosten');
		await submit('#field-new');
		http.expectNone({ method: 'POST', url: URL });

		expect(document.activeElement).toBe(element('#field-new-type'));
		expect(host.textContent).toContain(t('projects.fields.typeError'));

		await pickType('amount');

		expect(host.textContent).not.toContain(t('projects.fields.typeError'));
	});

	it('announces a missing name and a missing type, and goes to the first', async () => {
		await open();
		element('#field-new-type').focus();
		await submit('#field-new');
		http.expectNone({ method: 'POST', url: URL });
		const alerts = [...host.querySelectorAll('[role="alert"]')].map((alert) =>
			alert.textContent.trim(),
		);

		expect(alerts).toStrictEqual([
			t('projects.settings.nameError'),
			t('projects.fields.typeError'),
		]);
		expect(document.activeElement).toBe(element('#field-new'));
	});

	it.each([
		{ error: 'name_taken', text: 'projects.problem.nameTaken' },
		{ error: 'limit_reached', text: 'projects.problem.limitReached' },
		{ error: 'project_archived', text: 'projects.problem.archived' },
		{ error: 'forbidden', text: 'projects.problem.forbidden' },
		{ error: 'request_failed', text: 'projects.problem.other' },
	] as const)('keeps a new field that was refused with $error', async ({ error, text }) => {
		await open();
		await type('#field-new', 'Kosten');
		await pickType('number');
		await submit('#field-new');
		await refuse(URL, 'POST', error);
		await answer();

		expect(element('#field-new-error').textContent.trim()).toBe(
			t(text, { fields: 50, options: 100 }),
		);
		expect(field('#field-new').value).toBe('Kosten');
		expect(element('#field-new-type')).toHaveProperty('value', 'number');
	});

	it('renames a field and keeps a refused name beside it', async () => {
		await open();
		await type(`#field-name-${FIELDS.meter}`, 'Kosten');
		await submit(`#field-name-${FIELDS.meter}`);
		const request = http.expectOne(fieldUrl(FIELDS.meter));

		expect(request.request.body).toStrictEqual({ name: 'Kosten' });

		request.flush({ error: 'name_taken' }, { status: 409, statusText: 'No' });
		await answer();

		expect(field(`#field-name-${FIELDS.meter}`).value).toBe('Kosten');
		expect(element(`#field-error-${FIELDS.meter}`).textContent.trim()).toBe(
			t('projects.problem.nameTaken'),
		);
	});

	it('keeps what is typed through a reload and the change of another row', async () => {
		await open();
		await type(`#field-name-${FIELDS.meter}`, 'Stand');
		await type(`#option-name-${OPTIONS.attic}`, 'Speicher');
		await type(`#option-new-${FIELDS.place}`, 'Garten');
		await type('#field-new', 'Farbe');
		await pickType('text');
		await click(`#field-down-${FIELDS.reference}`);
		await agree(fieldUrl(FIELDS.reference), 'PATCH');
		await answer([
			...EXAMPLE_FIELDS.slice(1, 2),
			...EXAMPLE_FIELDS.slice(0, 1),
			...EXAMPLE_FIELDS.slice(2),
		]);

		expect(field(`#field-name-${FIELDS.meter}`).value).toBe('Stand');
		expect(field(`#option-name-${OPTIONS.attic}`).value).toBe('Speicher');
		expect(field(`#option-new-${FIELDS.place}`).value).toBe('Garten');
		expect(field('#field-new').value).toBe('Farbe');
		expect(element('#field-new-type')).toHaveProperty('value', 'text');
	});

	it('moves a field, and the next one only from the new order', async () => {
		await open();
		await click(`#field-down-${FIELDS.reference}`);
		const request = http.expectOne(fieldUrl(FIELDS.reference));

		expect(request.request.body).toStrictEqual({ index: 1 });

		await click(`#field-down-${FIELDS.cost}`);
		request.flush(null, NO_CONTENT);
		await turn();
		await click(`#field-down-${FIELDS.cost}`);
		http.expectNone(fieldUrl(FIELDS.cost));

		await answer();
		await click(`#field-down-${FIELDS.cost}`);

		expect(http.expectOne(fieldUrl(FIELDS.cost)).request.body).toStrictEqual({ index: 3 });
	});

	it('waits for a load that was asked after the move, not for an older one', async () => {
		await open();
		TestBed.inject(ProjectsApi).reload();
		await turn();
		const [older] = takeLoads();
		assert(older);
		await click(`#field-down-${FIELDS.reference}`);
		await agree(fieldUrl(FIELDS.reference), 'PATCH');
		older.flush({ fields: EXAMPLE_FIELDS });
		await turn();
		await click(`#field-down-${FIELDS.cost}`);
		http.expectNone(fieldUrl(FIELDS.cost));

		await answer();
		await click(`#field-down-${FIELDS.cost}`);

		expect(http.expectOne(fieldUrl(FIELDS.cost)).request.body).toStrictEqual({ index: 3 });
	});

	it('deletes a field with the number of tasks it said', async () => {
		await open();
		await click(`#field-delete-${FIELDS.cost}`);

		expect(element('dialog').textContent).toContain(t('projects.fields.deleteText', { count: 4 }));

		await submit('#delete-field-confirm');
		const request = http.expectOne(fieldUrl(FIELDS.cost));

		expect(request.request.body).toStrictEqual({ used: 4 });

		request.flush(null, NO_CONTENT);
		await answer(without(FIELDS.cost));

		expect(host.querySelector('dialog')).toBeNull();
		expect(document.activeElement).toBe(element(`#field-name-${FIELDS.inspection}`));
	});

	it('moves the focus to the field for a new one after the last deletion', async () => {
		await open(EXAMPLE_FIELDS.slice(0, 1));
		await click(`#field-delete-${FIELDS.reference}`);
		await submit('#delete-field-confirm');
		await agree(fieldUrl(FIELDS.reference), 'DELETE');
		await answer([]);

		expect(document.activeElement).toBe(element('#field-new'));
		expect(host.textContent).toContain(t('projects.fields.none'));
	});

	it('sends the number it showed, not the one of a reload under the click', async () => {
		await open();
		await click(`#field-delete-${FIELDS.meter}`);
		await reload(withUsed(FIELDS.meter, 5));

		expect(element('dialog').textContent).toContain(t('projects.fields.deleteText', { count: 1 }));

		await submit('#delete-field-confirm');

		expect(http.expectOne(fieldUrl(FIELDS.meter)).request.body).toStrictEqual({ used: 1 });
	});

	it('takes the new number only from a read after the refusal, with the reason', async () => {
		await open();
		await click(`#field-delete-${FIELDS.meter}`);
		await submit('#delete-field-confirm');
		// A load from before the refusal is still on its way.
		TestBed.inject(ProjectsApi).reload();
		await turn();
		const [older] = takeLoads();
		await refuse(fieldUrl(FIELDS.meter), 'DELETE', 'usage_changed');
		const [read] = takeLoads();
		older.flush({ fields: EXAMPLE_FIELDS });
		await turn();

		// Until the number is there, the dialog waits and does not ask to check it.
		expect(element('#delete-field-confirm').getAttribute('aria-disabled')).toBe('true');
		expect(host.querySelector('dialog [role="alert"]')).toBeNull();

		await submit('#delete-field-confirm');
		http.expectNone(fieldUrl(FIELDS.meter));
		read.flush({ fields: withUsed(FIELDS.meter, 5) });
		await turn();

		expect(element('dialog [role="alert"]').textContent).toContain(
			t('projects.problem.usageChanged'),
		);
		expect(element('dialog').textContent).toContain(t('projects.fields.deleteText', { count: 5 }));

		await submit('#delete-field-confirm');

		expect(http.expectOne(fieldUrl(FIELDS.meter)).request.body).toStrictEqual({ used: 5 });
	});

	it('does not ask to check a number that could not be loaded', async () => {
		await open();
		await click(`#field-delete-${FIELDS.meter}`);
		await submit('#delete-field-confirm');
		await refuse(fieldUrl(FIELDS.meter), 'DELETE', 'usage_changed');
		for (const read of takeLoads())
			read.flush({ error: 'request_failed' }, { status: 500, statusText: 'No' });
		await turn();

		expect(element('dialog [role="alert"]').textContent).toContain(t('projects.problem.other'));
		expect(element('#delete-field-confirm').getAttribute('aria-disabled')).toBe('false');
	});

	it('sends the number of an option as it showed it', async () => {
		await open();
		await click(`#option-delete-${OPTIONS.cellar}`);
		await reload(optionsUsed(7));

		expect(element('dialog').textContent).toContain(t('projects.options.deleteText', { count: 2 }));

		await submit('#delete-field-confirm');

		expect(http.expectOne(optionUrl(OPTIONS.cellar)).request.body).toStrictEqual({ used: 2 });
	});

	it('asks again with the new number of an option', async () => {
		await open();
		await click(`#option-delete-${OPTIONS.cellar}`);
		await submit('#delete-field-confirm');
		await refuse(optionUrl(OPTIONS.cellar), 'DELETE', 'usage_changed');
		await answer(optionsUsed(7));

		expect(element('dialog').textContent).toContain(t('projects.options.deleteText', { count: 7 }));

		await submit('#delete-field-confirm');

		expect(http.expectOne(optionUrl(OPTIONS.cellar)).request.body).toStrictEqual({ used: 7 });
	});

	it('leaves the dialog of another field alone when the new number comes late', async () => {
		await open();
		await click(`#field-delete-${FIELDS.meter}`);
		await submit('#delete-field-confirm');
		await refuse(fieldUrl(FIELDS.meter), 'DELETE', 'usage_changed');
		const [read] = takeLoads();
		await reload(without(FIELDS.meter));
		await click(`#field-delete-${FIELDS.cost}`);
		read.flush({ fields: withUsed(FIELDS.meter, 5) });
		await turn();

		expect(element('dialog h2').textContent).toBe(
			t('projects.fields.deleteTitle', { name: 'Kosten' }),
		);
		expect(host.querySelector('dialog [role="alert"]')).toBeNull();
	});

	it('leaves the dialog of another field alone when a deletion is agreed late', async () => {
		await open();
		await click(`#field-delete-${FIELDS.meter}`);
		await submit('#delete-field-confirm');
		await reload(without(FIELDS.meter));
		await click(`#field-delete-${FIELDS.cost}`);
		await agree(fieldUrl(FIELDS.meter), 'DELETE');

		expect(element('dialog h2').textContent).toBe(
			t('projects.fields.deleteTitle', { name: 'Kosten' }),
		);
	});

	describe('renamed elsewhere while the dialog is open', () => {
		const renamed = EXAMPLE_FIELDS.map((entry) =>
			entry.id === FIELDS.meter ? { ...entry, name: 'Stand' } : entry,
		);

		beforeEach(async () => {
			await open();
			await click(`#field-delete-${FIELDS.meter}`);
			await reload(renamed);
		});

		it('says the name of the title once the field is deleted', async () => {
			await submit('#delete-field-confirm');
			await agree(fieldUrl(FIELDS.meter), 'DELETE');

			expect(host.textContent).toContain(t('projects.fields.deleted', { name: 'Stand' }));
		});

		it('says the name of the title when the deletion finds the field gone', async () => {
			await submit('#delete-field-confirm');
			await refuse(fieldUrl(FIELDS.meter), 'DELETE', 'not_found');

			expect(element('[role="alert"]').textContent).toContain(gone('Stand'));
		});

		it('says the name of the title when the field goes away under the dialog', async () => {
			await reload(without(FIELDS.meter));

			expect(element('[role="alert"]').textContent).toContain(gone('Stand'));
		});
	});

	it('does not offer to delete an amount field without the right, and says why', async () => {
		await open(FIELDS_WITHOUT_AMOUNTS);
		const button = `#field-delete-${FIELDS.cost}`;

		expect(element(button).getAttribute('aria-disabled')).toBe('true');
		expect(described(button)).toBe(t('projects.fields.deleteAmount'));

		await click(button);

		expect(host.querySelector('dialog')).toBeNull();
	});

	it('sends no deletion once the right to see amounts went away in the open dialog', async () => {
		await open();
		await click(`#field-delete-${FIELDS.cost}`);
		await reload(FIELDS_WITHOUT_AMOUNTS);

		expect(element('dialog').textContent).toContain(t('projects.fields.deleteAmount'));

		await submit('#delete-field-confirm');
		http.expectNone(fieldUrl(FIELDS.cost));
	});

	it('closes the dialog of a field that is gone and keeps the focus on the page', async () => {
		await open();
		await click(`#field-delete-${FIELDS.cost}`);
		await reload(without(FIELDS.cost));

		expect(host.querySelector('dialog')).toBeNull();
		expect(document.activeElement).toBe(element(`#field-name-${FIELDS.inspection}`));
		expect(element('[role="alert"]').textContent).toContain('Kosten');
	});

	it('adds, renames and moves options', async () => {
		await open();
		await type(`#option-new-${FIELDS.place}`, 'Garten');
		await submit(`#option-new-${FIELDS.place}`);
		const created = http.expectOne(`${fieldUrl(FIELDS.place)}/options`);

		expect(created.request.body).toStrictEqual({ name: 'Garten' });

		created.flush({ id: OPTIONS.attic }, { status: 201, statusText: 'Created' });
		await answer();
		await type(`#option-name-${OPTIONS.cellar}`, 'Untergeschoss');
		await submit(`#option-name-${OPTIONS.cellar}`);
		const renamed = http.expectOne(optionUrl(OPTIONS.cellar));

		expect(renamed.request.body).toStrictEqual({ name: 'Untergeschoss' });

		renamed.flush(null, NO_CONTENT);
		await answer();
		await click(`#option-up-${OPTIONS.stairs}`);
		const moved = http.expectOne(optionUrl(OPTIONS.stairs));

		expect(moved.request.body).toStrictEqual({ index: 0 });
	});

	it('deletes an option with the number of tasks it said', async () => {
		await open();
		await click(`#option-delete-${OPTIONS.cellar}`);

		expect(element('dialog').textContent).toContain(t('projects.options.deleteText', { count: 2 }));

		await submit('#delete-field-confirm');
		const deleted = http.expectOne(optionUrl(OPTIONS.cellar));

		expect(deleted.request.body).toStrictEqual({ used: 2 });

		deleted.flush(null, NO_CONTENT);
		await turn();

		expect(document.activeElement).toBe(element(`#option-name-${OPTIONS.stairs}`));
	});

	it('goes to the next field when a load shows the deletion before its answer', async () => {
		await open();
		await click(`#field-delete-${FIELDS.meter}`);
		await submit('#delete-field-confirm');
		await reload(without(FIELDS.meter));
		await agree(fieldUrl(FIELDS.meter), 'DELETE');

		expect(document.activeElement).toBe(element(`#field-name-${FIELDS.cost}`));
	});

	it('says that a field to rename is gone', async () => {
		await open();
		await type(`#field-name-${FIELDS.meter}`, 'Stand');
		await submit(`#field-name-${FIELDS.meter}`);
		await refuse(fieldUrl(FIELDS.meter), 'PATCH', 'not_found');
		await answer(without(FIELDS.meter));

		expect(element('[role="alert"]').textContent).toContain(gone('Zählerstand in kWh'));
	});

	it.each([
		{ first: 'answer', meanwhile: turn },
		{ first: 'load', meanwhile: async (): Promise<void> => reload(without(FIELDS.meter)) },
	])('says that a field to delete is gone, with the $first first', async ({ meanwhile }) => {
		await open();
		await click(`#field-delete-${FIELDS.meter}`);
		await submit('#delete-field-confirm');
		await meanwhile();
		await refuse(fieldUrl(FIELDS.meter), 'DELETE', 'not_found');
		await answer(without(FIELDS.meter));

		expect(host.querySelector('dialog')).toBeNull();
		expect(element('[role="alert"]').textContent).toContain(gone('Zählerstand in kWh'));
		expect(document.activeElement).toBe(element(`#field-name-${FIELDS.cost}`));
	});

	it('takes over when a field goes away under the open dialog of its option', async () => {
		await open();
		element(`#option-delete-${OPTIONS.cellar}`).focus();
		await click(`#option-delete-${OPTIONS.cellar}`);
		await reload(without(FIELDS.place));

		expect(host.querySelector('dialog')).toBeNull();
		expect(element('[role="alert"]').textContent).toContain(gone('Ort'));
		expect(document.activeElement).toBe(element(`#field-name-${FIELDS.contact}`));
	});

	it('takes over a refused deletion of an option whose field is gone', async () => {
		await open();
		await click(`#option-delete-${OPTIONS.cellar}`);
		element('#delete-field-confirm').focus();
		await submit('#delete-field-confirm');
		await refuse(optionUrl(OPTIONS.cellar), 'DELETE', 'not_found');
		await answer(without(FIELDS.place));

		expect(element('[role="alert"]').textContent).toContain(gone('Ort'));
		expect(document.activeElement).toBe(element(`#field-name-${FIELDS.contact}`));
	});

	it.each([
		{ method: 'PATCH', selector: `#option-name-${OPTIONS.cellar}`, url: optionUrl(OPTIONS.cellar) },
		{
			method: 'POST',
			selector: `#option-new-${FIELDS.place}`,
			url: `${fieldUrl(FIELDS.place)}/options`,
		},
	])('takes over a refused $method of an option whose field is gone', async (row) => {
		await open();
		await type(row.selector, 'Garten');
		element(row.selector).focus();
		await submit(row.selector);
		await refuse(row.url, row.method, 'not_found');
		await answer(without(FIELDS.place));

		expect(element('[role="alert"]').textContent).toContain(gone('Ort'));
		expect(document.activeElement).toBe(element(`#field-name-${FIELDS.contact}`));
	});

	it('takes over when a field goes away before the answer about its option', async () => {
		await open();
		await type(`#option-name-${OPTIONS.cellar}`, 'Garten');
		await submit(`#option-name-${OPTIONS.cellar}`);
		await reload(without(FIELDS.place));

		expect(element('[role="alert"]').textContent).toContain(gone('Ort'));

		await refuse(optionUrl(OPTIONS.cellar), 'PATCH', 'not_found');
		await answer(without(FIELDS.place));

		expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
	});

	it('takes over when a field goes away with a refused name of its option', async () => {
		await open();
		await type(`#option-name-${OPTIONS.cellar}`, 'Treppenhaus');
		await submit(`#option-name-${OPTIONS.cellar}`);
		await refuse(optionUrl(OPTIONS.cellar), 'PATCH', 'name_taken');
		await answer();
		await reload(without(FIELDS.place));

		expect(element('[role="alert"]').textContent).toContain(gone('Ort'));
	});

	it('takes over when a field goes away with a refused move of its option', async () => {
		await open();
		await click(`#option-down-${OPTIONS.cellar}`);
		await refuse(optionUrl(OPTIONS.cellar), 'PATCH', 'not_found');
		await answer(without(FIELDS.place));

		expect(element('[role="alert"]').textContent).toContain(gone('Ort'));
	});

	it('closes the dialog of a field that is gone without waiting for a load', async () => {
		await open();
		await click(`#field-delete-${FIELDS.meter}`);
		element('#delete-field-confirm').focus();
		await submit('#delete-field-confirm');
		await reload(without(FIELDS.meter));
		await refuse(fieldUrl(FIELDS.meter), 'DELETE', 'not_found');

		expect(document.activeElement).toBe(element(`#field-name-${FIELDS.cost}`));
	});

	it.each([
		{ first: 'answer', meanwhile: turn },
		{ first: 'load', meanwhile: async (): Promise<void> => reload(without(FIELDS.place)) },
	])(
		'says nothing more about a field deleted here with a refused option, $first first',
		async ({ meanwhile }) => {
			await open();
			await type(`#option-name-${OPTIONS.cellar}`, 'Treppenhaus');
			await submit(`#option-name-${OPTIONS.cellar}`);
			await refuse(optionUrl(OPTIONS.cellar), 'PATCH', 'name_taken');
			await answer();
			await click(`#field-delete-${FIELDS.place}`);
			await submit('#delete-field-confirm');
			await meanwhile();
			await agree(fieldUrl(FIELDS.place), 'DELETE');
			await answer(without(FIELDS.place));

			expect(host.querySelector('[role="alert"]')).toBeNull();
			expect(element('[role="status"]').textContent).toContain('Ort');
		},
	);

	it('names the field of an option on its buttons, in the dialog and after deleting', async () => {
		await open();

		for (const part of ['up', 'down', 'delete']) {
			const button = element(`#option-${part}-${OPTIONS.cellar}`);

			expect(button.getAttribute('aria-label')).toContain('Option Keller von Ort');
		}

		await click(`#option-delete-${OPTIONS.cellar}`);
		const params = { field: 'Ort', name: 'Keller' };

		expect(element('dialog h2').textContent).toBe(t('projects.options.deleteTitle', params));

		await submit('#delete-field-confirm');
		await agree(optionUrl(OPTIONS.cellar), 'DELETE');

		expect(element('app-field-options [role="status"]').textContent.trim()).toBe(
			t('projects.options.deleted', params),
		);
	});

	it('shows an archived project read-only', async () => {
		await open(EXAMPLE_FIELDS, { ...MANAGED, archived: true });
		const buttons = [...host.querySelectorAll('.settings-row button.wg-btn')];

		expect(buttons.length).toBeGreaterThan(0);
		expect(buttons.every((button) => button.getAttribute('aria-disabled') === 'true')).toBe(true);
		expect([...host.querySelectorAll('input')].every((input) => input.readOnly)).toBe(true);
		expect(element('#field-new-type')).toHaveProperty('disabled', true);
	});

	it('sends nothing in an archived project', async () => {
		await open(EXAMPLE_FIELDS, { ...MANAGED, archived: true });
		await submit('#field-new');
		await submit(`#field-name-${FIELDS.cost}`);
		await click(`#field-delete-${FIELDS.meter}`);
		await click(`#option-down-${OPTIONS.cellar}`);

		expect(host.querySelector('dialog')).toBeNull();
		expect(http.match(({ method }) => method !== 'GET')).toHaveLength(0);
	});

	it('says when the fields could not be loaded, and keeps those on screen', async () => {
		await open();
		TestBed.inject(ProjectsApi).reload();
		await turn();
		http
			.expectOne({ method: 'GET', url: URL })
			.flush({ error: 'request_failed' }, { status: 500, statusText: 'No' });
		await turn();

		expect(host.textContent).toContain(t('projects.fields.loadError'));
		expect(names()).toHaveLength(EXAMPLE_FIELDS.length);

		await click('#fields-retry');
		await answer();

		expect(host.textContent).not.toContain(t('projects.fields.loadError'));
	});

	it('does nothing visible when an answer comes after leaving the page', async () => {
		await open();
		await click(`#field-delete-${FIELDS.cost}`);
		await submit('#delete-field-confirm');
		const request = http.expectOne(fieldUrl(FIELDS.cost));
		const elsewhere = document.createElement('button');
		document.body.append(elsewhere);
		fixture.destroy();
		elsewhere.focus();
		request.flush(null, NO_CONTENT);
		await turn();

		expect(document.activeElement).toBe(elsewhere);
	});
});
