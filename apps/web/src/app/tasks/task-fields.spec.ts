/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
/* oxlint-disable import/max-dependencies -- the fields are tested in the page, with real requests */
import { provideHttpClient } from '@angular/common/http';
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
	type AmountChange,
	type ApiErrorCode,
	API_PATHS,
	germanTranslator as t,
	type TaskDetail,
	type TaskField,
} from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession } from '#/auth/testing/fake-session-store';
import { FIELDS, OPTIONS } from '#/fields/testing/example-fields';
import {
	EMPTY_TASK_FIELDS,
	TASK_FIELDS,
	withFieldValue,
	withoutFields,
} from '#/fields/testing/example-task-fields';
import { I18n } from '#/i18n/i18n';
import { ProjectsApi } from '#/projects/projects-api';
import { EXAMPLE_PROJECT, TASKS } from '#/projects/testing/example-project';
import { EXAMPLE_PROVIDER, EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';
import { SETTINGS_STORAGE } from '#/settings/settings-store';
import { TaskRoute } from '#/tasks/task-route';
import { ERIKA, exampleDetail, GONE } from '#/tasks/testing/example-task';
import { settled } from '#/tasks/testing/settled';

const TASK_URL = `${API_PATHS.tasks}/${TASKS.gutter}`;
const PROJECT_URL = `${API_PATHS.projects}/${EXAMPLE_PROJECT.id}`;
const NAMES_URL = `${PROJECT_URL}/provider-names`;
const PROVIDER_URL = `${API_PATHS.providers}/${EXAMPLE_PROVIDER.id}`;
const NO_CONTENT = { status: 204, statusText: 'No Content' };
const PAULA = { active: true, id: 'cccccccc-0000-4000-8000-000000000001', name: 'Paula Probe' };
const [ROOFER] = EXAMPLE_PROVIDERS;
const ACTIVE_NAMES = EXAMPLE_PROVIDERS.filter(({ archivedAt }) => archivedAt === null).map(
	({ company, id }) => ({ company, id }),
);

const fieldUrl = (id: string): string => `${TASK_URL}/fields/${id}`;
const control = (id: string): string => `#task-field-${id}`;
const errorOf = (id: string): string => `#task-field-${id}-error`;

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	this.open = false;
}

const entriesOf = (page: HTMLElement): string[] =>
	[...page.querySelectorAll('.task-history li')].map((entry) =>
		entry.textContent.replaceAll('\u00A0', ' ').trim(),
	);

const lost = (field: string): string =>
	t('tasks.panel.unsaved', { field, reason: t('tasks.fields.gone') });

/**
 * @param field - A date field that is emptied or half typed: it has no value then.
 * @param validity - What the browser says of it.
 */
function setDate(field: HTMLInputElement, validity: Readonly<{ badInput: boolean }>): void {
	field.value = '';
	Object.defineProperty(field, 'validity', { configurable: true, value: validity });
}

/** Lets changes reach the page and the requests leave. */
async function turn(): Promise<void> {
	await settled();
	TestBed.tick();
	await settled();
	TestBed.tick();
}

describe('custom fields of an open task', () => {
	let http: HttpTestingController;
	let session: FakeSession;
	let harness: RouterTestingHarness;
	let host: HTMLElement;
	/** The task on the server. */
	let server: TaskDetail;
	/** Every address that was read. */
	let read: string[];

	beforeEach(() => {
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
		session = new FakeSession(BOARD_ME);
		server = exampleDetail({ fields: [...TASK_FIELDS] });
		read = [];
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([
					{
						children: [
							{ children: [], path: 'projekte/:id' },
							{ children: [], path: 'aufgaben/:id' },
							{ children: [], path: 'dienstleister/:id' },
						],
						component: TaskRoute,
						path: '',
					},
				]),
				{ provide: SessionStore, useValue: session },
				{ provide: SETTINGS_STORAGE, useValue: null },
			],
		});
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	function bodyOf(url: string): object | null {
		const bodies: Readonly<Record<string, object>> = {
			[API_PATHS.projects]: { projects: [] },
			[API_PATHS.providers]: { providers: EXAMPLE_PROVIDERS },
			[NAMES_URL]: { providers: ACTIVE_NAMES },
			[PROJECT_URL]: EXAMPLE_PROJECT,
			[PROVIDER_URL]: EXAMPLE_PROVIDER,
			[TASK_URL]: server,
			[`${PROJECT_URL}/people`]: { people: [ERIKA, PAULA] },
		};
		return bodies[url] ?? null;
	}

	/** Answers every read that waits; the changes stay for the spec. */
	async function answer(): Promise<void> {
		// A read may cause the next one: the task, then what its fields need.
		for (let round = 0; round < 4; round += 1) {
			// oxlint-disable-next-line eslint/no-await-in-loop -- one round after the other
			await turn();
			for (const request of http.match(({ method }) => method === 'GET')) {
				const { url } = request.request;
				read.push(url);
				const body = bodyOf(url);
				if (body !== null && !request.cancelled) request.flush(body);
			}
		}
		await turn();
	}

	async function open(changes: Partial<TaskDetail> = {}): Promise<void> {
		server = { ...server, ...changes };
		harness = await RouterTestingHarness.create();
		await harness.navigateByUrl(`/aufgaben/${TASKS.gutter}`, TaskRoute);
		const page = harness.routeNativeElement;
		assert(page);
		host = page;
		const root: unknown = harness.fixture.nativeElement;
		assert(root instanceof Node);
		document.body.append(root);
		await answer();
	}

	/** @param changes - What someone changed on the server meanwhile. */
	async function reload(changes: Partial<TaskDetail>): Promise<void> {
		server = { ...server, ...changes };
		TestBed.inject(ProjectsApi).reload();
		await answer();
	}

	async function leaveTask(): Promise<void> {
		await harness.navigateByUrl(`/projekte/${EXAMPLE_PROJECT.id}`);
		await turn();
	}

	function element(selector: string): HTMLElement {
		const found = host.querySelector<HTMLElement>(selector);
		assert(found, selector);
		return found;
	}

	function input(id: string): HTMLInputElement {
		const found = element(control(id));
		assert(found instanceof HTMLInputElement);
		return found;
	}

	function select(id: string): HTMLSelectElement {
		const found = element(control(id));
		assert(found instanceof HTMLSelectElement);
		return found;
	}

	const optionsOf = (id: string): string[] =>
		[...select(id).options].map((option) => option.text.trim());

	const alerts = (): string =>
		[...host.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent).join(' ');

	/**
	 * @param id - A field with text or a date.
	 * @param value - What is typed over what it has.
	 * @returns Its control, still with the focus.
	 */
	async function type(id: string, value: string): Promise<HTMLInputElement> {
		const field = input(id);
		field.focus();
		field.value = value;
		field.dispatchEvent(new Event('input'));
		await turn();
		return field;
	}

	async function fill(id: string, value: string): Promise<void> {
		const field = await type(id, value);
		field.blur();
		await turn();
	}

	async function choose(id: string, value: string): Promise<void> {
		const field = select(id);
		field.value = value;
		field.dispatchEvent(new Event('change'));
		await turn();
	}

	const links = (): (string | null)[] =>
		[...host.querySelectorAll('app-task-field-provider a')].map((link) =>
			link.getAttribute('href'),
		);

	const dialog = (): string => element('dialog[open]').textContent;

	async function duplicate(): Promise<void> {
		if (host.querySelector('#task-duplicate-confirm') === null) {
			element('#task-duplicate').click();
			await answer();
		}
		element('#task-duplicate-confirm').click();
		await turn();
	}

	const changes = (): TestRequest[] => http.match(({ method }) => method === 'PUT');

	function change(id: string): TestRequest {
		return http.expectOne({ method: 'PUT', url: fieldUrl(id) });
	}

	/**
	 * @param id - The field whose change is stored.
	 * @param value - Its value from then on, as the API answers it.
	 */
	async function agree(id: string, value: unknown): Promise<void> {
		server = { ...server, fields: withFieldValue(id, value, server.fields) };
		change(id).flush(null, NO_CONTENT);
		await answer();
	}

	async function refuse(id: string, error: ApiErrorCode, status = 409): Promise<void> {
		change(id).flush({ error }, { status, statusText: 'No' });
		await turn();
	}

	describe('showing', () => {
		it('labels every field and writes its value as the language does', async () => {
			await open();
			const labels = [...host.querySelectorAll('app-task-fields label')].map((label) =>
				label.textContent.trim(),
			);

			expect(labels).toStrictEqual([
				'Aktenzeichen',
				'Zählerstand in kWh',
				'Kosten (€)',
				'Letzte Prüfung',
				'Ort',
				'Vor Ort dabei',
				'Firma',
			]);
			expect({
				[FIELDS.company]: select(FIELDS.company).value,
				[FIELDS.contact]: select(FIELDS.contact).value,
				[FIELDS.cost]: input(FIELDS.cost).value,
				[FIELDS.inspection]: input(FIELDS.inspection).value,
				[FIELDS.meter]: input(FIELDS.meter).value,
				[FIELDS.place]: select(FIELDS.place).value,
				[FIELDS.reference]: input(FIELDS.reference).value,
			}).toStrictEqual({
				[FIELDS.company]: EXAMPLE_PROVIDER.id,
				[FIELDS.contact]: ERIKA.id,
				[FIELDS.cost]: '1.234,56',
				[FIELDS.inspection]: '2027-01-08',
				[FIELDS.meter]: '1.234,5',
				[FIELDS.place]: OPTIONS.stairs,
				[FIELDS.reference]: 'AZ 12/2027',
			});
		});

		it('offers an empty first entry, then what can be chosen', async () => {
			await open({ fields: [...EMPTY_TASK_FIELDS] });

			expect(optionsOf(FIELDS.place)).toStrictEqual([
				'Keine Angabe',
				'Keller',
				'Treppenhaus',
				'Dachboden',
			]);
			expect(optionsOf(FIELDS.contact)).toStrictEqual([
				'Keine Angabe',
				'Erika Beispiel',
				'Paula Probe',
			]);
			expect(optionsOf(FIELDS.company)).toStrictEqual([
				'Keine Angabe',
				...ACTIVE_NAMES.map(({ company }) => company),
			]);
			expect(select(FIELDS.place).value).toBe('');
		});

		it('keeps who can no longer be chosen in the select, marked with a word', async () => {
			const archived = { archived: true, company: 'Straßenglanz Reinigung', id: PAULA.id };
			await open({
				fields: withFieldValue(
					FIELDS.company,
					archived,
					withFieldValue(FIELDS.contact, { ...GONE, name: null }),
				),
			});

			expect(select(FIELDS.contact).selectedOptions[0]?.text.trim()).toBe(
				'Gelöschte Person (Nicht mehr wählbar)',
			);
			expect(select(FIELDS.company).selectedOptions[0]?.text.trim()).toBe(
				'Straßenglanz Reinigung (Archiviert)',
			);
		});

		it('lists the values for a reader, and says where there is none', async () => {
			await open({ fields: withFieldValue(FIELDS.reference, null), level: 'read' });
			const panel = element('app-task-fields');

			expect(panel.querySelectorAll('input, select')).toHaveLength(0);
			expect([...panel.querySelectorAll('dt')].map((term) => term.textContent)).toStrictEqual(
				TASK_FIELDS.map(({ name }) => name),
			);
			expect(
				[...panel.querySelectorAll('dd')]
					.slice(0, 6)
					.map((value) => value.textContent.replaceAll('\u00A0', ' ').trim()),
			).toStrictEqual([
				'Keine Angabe',
				'1.234,5',
				'1.234,56 €',
				'08.01.2027',
				'Treppenhaus',
				'Erika Beispiel',
			]);
			expect(read).not.toContain(NAMES_URL);
		});

		it('asks for the companies only with a field for them', async () => {
			await open({ fields: withoutFields(FIELDS.company) });

			expect(read).not.toContain(NAMES_URL);

			await reload({ fields: [...TASK_FIELDS] });

			expect(read).toContain(NAMES_URL);
			expect(optionsOf(FIELDS.company)).toHaveLength(ACTIVE_NAMES.length + 1);
		});
	});

	describe('the contact details of a provider', () => {
		it.each(['write', 'read'] as const)('are links with the permission and %s', async (level) => {
			await open({ level });

			expect(links()).toStrictEqual([
				'tel:+498005550103',
				'mailto:info@example.org',
				`/dienstleister/${EXAMPLE_PROVIDER.id}`,
			]);
		});

		it.each(['write', 'read'] as const)(
			'are not asked for without the permission, with %s',
			async (level) => {
				session.set({ ...BOARD_ME, permissions: ['amounts.read'] });
				await open({ level });

				expect(host.querySelector('app-task-fields')?.textContent).toContain(
					EXAMPLE_PROVIDER.company,
				);
				expect(links()).toStrictEqual([]);
				expect(read.filter((url) => url.startsWith(API_PATHS.providers))).toStrictEqual([]);
			},
		);

		it('leave the name and the way to the provider when they cannot be loaded', async () => {
			await open({ fields: [...EMPTY_TASK_FIELDS] });
			await choose(FIELDS.company, ROOFER.id);
			for (const request of http.match(`${API_PATHS.providers}/${ROOFER.id}`)) {
				request.flush({ error: 'request_failed' }, { status: 500, statusText: 'No' });
			}
			await turn();

			expect(select(FIELDS.company).selectedOptions[0]?.text.trim()).toBe(ROOFER.company);
			expect(links()).toStrictEqual([`/dienstleister/${ROOFER.id}`]);
			expect(element('app-task-field-provider').textContent).toContain(
				t('providers.problem.loadOne'),
			);
		});
	});

	describe('saving', () => {
		it.each([
			{ body: { type: 'text', value: 'AZ 13' }, id: FIELDS.reference, typed: '  AZ 13 ' },
			{ body: { type: 'text', value: null }, id: FIELDS.reference, typed: ' ' },
			{ body: { type: 'number', value: '1234.56' }, id: FIELDS.meter, typed: '1.234,56' },
			{ body: { type: 'number', value: '-5' }, id: FIELDS.meter, typed: '-5' },
			{ body: { type: 'number', value: null }, id: FIELDS.meter, typed: '' },
			{ body: { type: 'amount', value: 123_400 }, id: FIELDS.cost, typed: '1.234' },
			{ body: { type: 'amount', value: 1250 }, id: FIELDS.cost, typed: '12,50 €' },
			{ body: { type: 'amount', value: null }, id: FIELDS.cost, typed: '' },
			{ body: { type: 'date', value: '2027-02-01' }, id: FIELDS.inspection, typed: '2027-02-01' },
			{ body: { type: 'date', value: null }, id: FIELDS.inspection, typed: '' },
		])('sends $body when a field is left with "$typed"', async ({ body, id, typed }) => {
			await open();
			await fill(id, typed);

			expect(change(id).request.body).toStrictEqual(body);
		});

		it.each([
			{ body: { type: 'text', value: 'AZ 13' }, id: FIELDS.reference, typed: 'AZ 13' },
			{ body: { type: 'number', value: '7' }, id: FIELDS.meter, typed: '7' },
			{ body: { type: 'amount', value: 700 }, id: FIELDS.cost, typed: '7' },
			{ body: { type: 'date', value: '2027-02-01' }, id: FIELDS.inspection, typed: '2027-02-01' },
		])('sends $body with Enter', async ({ body, id, typed }) => {
			await open();
			const field = await type(id, typed);
			field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
			await turn();

			expect(change(id).request.body).toStrictEqual(body);
			expect(document.activeElement).toBe(field);
		});

		it.each([
			{ body: { type: 'choice', value: OPTIONS.attic }, id: FIELDS.place, picked: OPTIONS.attic },
			{ body: { type: 'choice', value: null }, id: FIELDS.place, picked: '' },
			{ body: { type: 'person', value: PAULA.id }, id: FIELDS.contact, picked: PAULA.id },
			{ body: { type: 'provider', value: ROOFER.id }, id: FIELDS.company, picked: ROOFER.id },
		])('sends $body when chosen', async ({ body, id, picked }) => {
			await open();
			await choose(id, picked);

			expect(change(id).request.body).toStrictEqual(body);
		});

		it('sends nothing for a field that was only visited or typed back', async () => {
			await open();
			for (const id of [FIELDS.cost, FIELDS.inspection]) {
				input(id).focus();
				input(id).blur();
			}
			await fill(FIELDS.meter, '1234,50');

			expect(changes()).toHaveLength(0);
			expect(input(FIELDS.meter).value).toBe('1.234,5');
		});

		it('writes a number as the language does once it is saved, and loads the task', async () => {
			await open();
			await fill(FIELDS.cost, '98765,4');
			read = [];
			await agree(FIELDS.cost, 9_876_540);

			expect(input(FIELDS.cost).value).toBe('98.765,40');
			expect(read).toContain(TASK_URL);
		});

		it('sends two fields one after the other', async () => {
			await open();
			await fill(FIELDS.reference, 'AZ 13');
			await fill(FIELDS.meter, '7');
			const sent = changes();

			expect(sent.map(({ request }) => request.url)).toStrictEqual([fieldUrl(FIELDS.reference)]);

			for (const request of sent) request.flush(null, NO_CONTENT);
			await turn();

			expect(change(FIELDS.meter).request.body).toStrictEqual({ type: 'number', value: '7' });
			expect(input(FIELDS.reference).value).toBe('AZ 13');
		});

		it('shows a field that is new in a load beside what is typed', async () => {
			await open({ fields: withoutFields(FIELDS.meter) });
			await type(FIELDS.cost, '12,');
			await reload({ fields: [...TASK_FIELDS] });

			expect(input(FIELDS.meter).value).toBe('1.234,5');
			expect(input(FIELDS.cost).value).toBe('12,');
		});
	});

	describe('an unclear number', () => {
		it.each([
			{ example: '1.234,5', id: FIELDS.meter, key: 'tasks.fields.numberError' },
			{ example: '1.234,56', id: FIELDS.cost, key: 'tasks.fields.amountError' },
		] as const)('is refused at the field with an example: $example', async (row) => {
			await open();
			await fill(row.id, '12.5');

			expect(changes()).toHaveLength(0);
			expect(element(errorOf(row.id)).textContent.trim()).toBe(
				t(row.key, { example: row.example }),
			);
			expect(input(row.id).getAttribute('aria-describedby')).toBe(`task-field-${row.id}-error`);
			expect(input(row.id).getAttribute('aria-invalid')).toBe('true');

			await reload({});

			expect(input(row.id).value).toBe('12.5');
		});

		it.each([
			{ id: FIELDS.meter, text: 'höchstens 12 Stellen vor dem Komma', typed: '1234567890123' },
			{ id: FIELDS.cost, text: 'und 999.999.999,99 € liegen', typed: '1.000.000.000' },
		])('names the limit for $typed, which is clear but too large', async (row) => {
			await open();
			await fill(row.id, row.typed);

			expect(changes()).toHaveLength(0);
			expect(element(errorOf(row.id)).textContent.replaceAll('\u00A0', ' ')).toContain(row.text);
			expect(input(row.id).value).toBe(row.typed);
		});

		it('is read again in the language the person changed to', async () => {
			await open();
			await fill(FIELDS.cost, '12.5');
			await TestBed.inject(I18n).use('en');
			await turn();
			input(FIELDS.cost).focus();
			input(FIELDS.cost).blur();
			await turn();

			expect(change(FIELDS.cost).request.body).toStrictEqual({ type: 'amount', value: 1250 });
		});

		it('follows the language of the person', async () => {
			await TestBed.inject(I18n).use('en');
			await open();

			expect(input(FIELDS.cost).value).toBe('1,234.56');

			await fill(FIELDS.cost, '1.234,56');

			expect(changes()).toHaveLength(0);
			expect(element(errorOf(FIELDS.cost)).textContent).toContain('1,234.56');

			await fill(FIELDS.cost, '12.5');

			expect(change(FIELDS.cost).request.body).toStrictEqual({ type: 'amount', value: 1250 });
		});
	});

	describe('while someone types', () => {
		it('keeps the text through a load', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			await reload({ fields: withFieldValue(FIELDS.cost, 999) });

			expect(input(FIELDS.cost).value).toBe('12,5');
		});

		it('keeps the text and its meaning through a change of the language', async () => {
			await open();
			const field = await type(FIELDS.cost, '1.234');
			await TestBed.inject(I18n).use('en');
			await turn();

			expect(field.value).toBe('1.234');
			expect(input(FIELDS.meter).value).toBe('1,234.5');

			field.blur();
			await turn();

			// In English the same text would be 1.23 euros and a bit.
			expect(change(FIELDS.cost).request.body).toStrictEqual({ type: 'amount', value: 123_400 });
		});

		it('keeps an incomplete date out of the way of a load, and refuses it when left', async () => {
			await open();
			const field = await type(FIELDS.inspection, '');
			Object.defineProperty(field, 'validity', { value: { badInput: true } });
			field.dispatchEvent(new Event('input'));
			await reload({ fields: withFieldValue(FIELDS.inspection, '2027-03-03') });

			// Anything written into the control would take the typed parts away.
			expect(field.value).toBe('');

			field.blur();
			await turn();

			expect(changes()).toHaveLength(0);
			expect(element(errorOf(FIELDS.inspection)).textContent).toContain(t('tasks.panel.dateError'));
		});

		/*
		 * Chromium tells only of the first part of a date that is emptied, and nothing of parts that are
		 * typed into an empty date: the control says more than its events.
		 */
		it('saves a date that was emptied part by part', async () => {
			await open();
			const field = input(FIELDS.inspection);
			field.focus();
			setDate(field, { badInput: true });
			field.dispatchEvent(new Event('input'));
			await turn();
			setDate(field, { badInput: false });
			field.blur();
			await turn();

			expect(change(FIELDS.inspection).request.body).toStrictEqual({ type: 'date', value: null });
			expect(field.value).toBe('');
			expect(alerts()).toBe('');
		});

		it('refuses parts of a date in an empty field', async () => {
			await open({ fields: withFieldValue(FIELDS.inspection, null) });
			const field = input(FIELDS.inspection);
			field.focus();
			setDate(field, { badInput: true });
			field.blur();
			await turn();

			expect(changes()).toHaveLength(0);
			expect(element(errorOf(FIELDS.inspection)).textContent).toContain(t('tasks.panel.dateError'));
		});

		it('puts a pasted text on one line, up to the limit', async () => {
			await open();
			const field = await type(FIELDS.reference, 'Teil : Ende');
			field.setSelectionRange(5, 5);
			const paste = new Event('paste', { cancelable: true });
			Object.defineProperty(paste, 'clipboardData', {
				value: { getData: () => 'eins\r\nzwei\n' },
			});
			field.dispatchEvent(paste);
			await turn();

			expect(paste.defaultPrevented).toBe(true);
			expect(field.value).toBe('Teil eins zwei: Ende');
			expect(field.maxLength).toBe(500);

			field.value = 'a'.repeat(498);
			field.setSelectionRange(498, 498);
			field.dispatchEvent(paste);

			expect(field.value).toBe(`${'a'.repeat(498)}ei`);

			field.blur();
			await turn();

			expect(change(FIELDS.reference).request.body).toStrictEqual({
				type: 'text',
				value: `${'a'.repeat(498)}ei`,
			});
		});
	});

	describe('a refused save', () => {
		it.each([
			{ code: 'forbidden', key: 'projects.problem.forbidden' },
			{ code: 'project_archived', key: 'projects.problem.archived' },
			{ code: 'request_failed', key: 'projects.problem.other' },
			{ code: 'not_found', key: 'tasks.fields.gone' },
		] as const)('keeps the typed text and says why: $code', async ({ code, key }) => {
			await open();
			await fill(FIELDS.cost, '12,5');
			read = [];
			await refuse(FIELDS.cost, code);
			await answer();

			expect(input(FIELDS.cost).value).toBe('12,5');
			expect(element(errorOf(FIELDS.cost)).textContent.trim()).toBe(t(key));
			expect(read).toContain(TASK_URL);

			input(FIELDS.cost).focus();
			input(FIELDS.cost).blur();
			await turn();

			expect(change(FIELDS.cost).request.body).toStrictEqual({ type: 'amount', value: 1250 });
		});

		it.each([
			{
				code: 'not_found',
				id: FIELDS.place,
				key: 'tasks.fields.optionGone',
				picked: OPTIONS.attic,
			},
			{
				code: 'not_assignable',
				id: FIELDS.contact,
				key: 'tasks.problem.notAssignable',
				picked: PAULA.id,
			},
			{
				code: 'not_assignable',
				id: FIELDS.company,
				key: 'tasks.fields.providerGone',
				picked: ROOFER.id,
			},
		] as const)('takes a choice back and says why: $key', async ({ code, id, key, picked }) => {
			await open();
			const before = select(id).value;
			await choose(id, picked);

			expect(select(id).value).toBe(picked);

			await refuse(id, code);
			await answer();

			expect(select(id).value).toBe(before);
			expect(element(errorOf(id)).textContent.trim()).toBe(t(key));
			expect(select(id).getAttribute('aria-describedby')).toBe(`task-field-${id}-error`);
		});

		it.each([
			{ sent: '2027-02-01', typed: '2027-02-01' },
			// The control must not show the old date again: the next blur would delete a date they see.
			{ sent: null, typed: '' },
		])('keeps the date "$typed" and sends it again', async ({ sent, typed }) => {
			await open();
			await fill(FIELDS.inspection, typed);
			await refuse(FIELDS.inspection, 'request_failed', 500);
			await answer();

			expect(input(FIELDS.inspection).value).toBe(typed);
			expect(element(errorOf(FIELDS.inspection)).textContent).toContain(
				t('projects.problem.other'),
			);

			input(FIELDS.inspection).focus();
			input(FIELDS.inspection).blur();
			await turn();

			expect(change(FIELDS.inspection).request.body).toStrictEqual({ type: 'date', value: sent });
		});

		it('leaves the other fields to be saved', async () => {
			await open();
			await fill(FIELDS.cost, '12,5');
			await fill(FIELDS.reference, 'AZ 13');
			await refuse(FIELDS.cost, 'not_found', 404);
			server = { ...server, fields: withoutFields(FIELDS.cost) };
			await answer();
			await agree(FIELDS.reference, 'AZ 13');

			expect(input(FIELDS.reference).value).toBe('AZ 13');
			expect(alerts()).toContain('Kosten');
			expect(alerts()).not.toContain('Aktenzeichen');
		});
	});

	describe('a field that goes away', () => {
		it.each([
			{ id: FIELDS.reference, name: 'Aktenzeichen', typed: 'AZ 13' },
			// The same as for a field that was deleted: the right to amounts went away.
			{ id: FIELDS.cost, name: 'Kosten', typed: '12,5' },
		])('leaves the typed text of $name on the page', async ({ id, name, typed }) => {
			await open();
			await type(id, typed);
			await reload({ fields: withoutFields(id) });

			expect(host.querySelector(control(id))).toBeNull();
			expect(alerts()).toContain(lost(name));
			expect(host.textContent).toContain(t('tasks.panel.typed', { text: typed }));
			expect(changes()).toHaveLength(0);
		});

		it('says nothing when nothing was typed', async () => {
			await open();
			await reload({ fields: withoutFields(FIELDS.cost) });

			expect(alerts()).toBe('');
			expect(host.textContent).not.toContain('Kosten');
		});

		it.each([
			{ id: FIELDS.reference, name: 'Aktenzeichen', set: async () => fill(FIELDS.reference, 'A') },
			{ id: FIELDS.place, name: 'Ort', set: async () => choose(FIELDS.place, OPTIONS.attic) },
		])('keeps the reason of the refused save of $name through the load', async (row) => {
			await open();
			await row.set();
			await refuse(row.id, 'not_found', 404);
			server = { ...server, fields: withoutFields(row.id) };
			await answer();

			expect(alerts()).toContain(lost(row.name));
		});

		it('says so too when the load comes before the refusal', async () => {
			await open();
			await fill(FIELDS.reference, 'AZ 13');
			await reload({ fields: withoutFields(FIELDS.reference) });

			expect(alerts()).toBe('');

			await refuse(FIELDS.reference, 'not_found', 404);

			expect(alerts()).toContain(lost('Aktenzeichen'));
			expect(host.textContent).toContain(t('tasks.panel.typed', { text: 'AZ 13' }));
		});

		it('gives the typed text back to a field that returns', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			await reload({ fields: withoutFields(FIELDS.cost) });
			await reload({ fields: [...TASK_FIELDS] });

			expect(input(FIELDS.cost).value).toBe('12,5');
			expect(alerts()).toBe('');
		});

		it('hands the focus to the message, or to the next field', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			await reload({ fields: withoutFields(FIELDS.cost) });

			expect(document.activeElement?.getAttribute('role')).toBe('alert');

			input(FIELDS.meter).focus();
			await reload({ fields: withoutFields(FIELDS.cost, FIELDS.meter) });

			expect(document.activeElement).toBe(input(FIELDS.inspection));
		});

		it('hands the focus to the message about this field, not to an older one', async () => {
			await open();
			await type(FIELDS.reference, 'AZ 13');
			await reload({ fields: withoutFields(FIELDS.reference) });
			await type(FIELDS.cost, '12,5');
			await reload({ fields: withoutFields(FIELDS.reference, FIELDS.cost) });

			expect(document.activeElement?.textContent).toContain('Kosten');
		});

		it('hands the focus to the message about a choice that was taken back', async () => {
			await open();
			select(FIELDS.place).focus();
			await choose(FIELDS.place, OPTIONS.attic);
			await refuse(FIELDS.place, 'not_found', 404);
			server = { ...server, fields: withoutFields(FIELDS.place) };
			await answer();

			expect(document.activeElement?.textContent).toContain(lost('Ort'));
		});

		it('hands the focus back when the last field goes away, also from a link in it', async () => {
			await open();
			element('app-task-field-provider a').focus();
			await reload({ fields: withoutFields(FIELDS.company) });

			expect(document.activeElement).toBe(select(FIELDS.contact));
		});

		it('hands the focus to the title of the task when no field is left', async () => {
			await open({ fields: TASK_FIELDS.filter(({ id }) => id === FIELDS.cost) });
			input(FIELDS.cost).focus();
			await reload({ fields: [] });

			expect(document.activeElement?.id).toBe('task-panel-title');
		});

		it('does not take the focus from another field', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			element('#task-name').focus();
			await turn();
			await refuse(FIELDS.cost, 'not_found', 404);
			server = { ...server, fields: withoutFields(FIELDS.cost) };
			await answer();

			expect(document.activeElement?.id).toBe('task-name');
		});
	});

	it.each([
		{ differs: { level: 'read' }, key: 'projects.problem.forbidden' },
		{ differs: { archived: true }, key: 'projects.problem.archived' },
	] as const)('keeps typed text on the page when nobody may write: $key', async (row) => {
		await open();
		await type(FIELDS.cost, '12,5');
		await reload(row.differs);

		expect(host.querySelector(control(FIELDS.cost))).toBeNull();
		expect(alerts()).toContain(t('tasks.panel.unsaved', { field: 'Kosten', reason: t(row.key) }));
		expect(host.textContent).toContain(t('tasks.panel.typed', { text: '12,5' }));
		expect(document.activeElement?.getAttribute('role')).toBe('alert');
	});

	describe('the focus in a field when nobody may write any more', () => {
		it.each(['#task-name', '#task-priority', '#task-done'])(
			'hands the focus from %s to the title without a change',
			async (selector) => {
				await open();
				element(selector).focus();
				await reload({ archived: true });

				expect(alerts()).toBe('');
				expect(document.activeElement?.id).toBe('task-panel-title');
			},
		);

		it('does the same for a field of the project', async () => {
			await open();
			select(FIELDS.place).focus();
			await reload({ level: 'read' });

			expect(document.activeElement?.id).toBe('task-panel-title');
		});

		it('leaves the focus on a control that stays', async () => {
			await open();
			element('#task-panel-close').focus();
			await reload({ archived: true });

			expect(document.activeElement?.id).toBe('task-panel-close');
		});
	});

	it('keeps the focus when someone changes the order of the fields', async () => {
		await open();
		for (const id of [FIELDS.reference, FIELDS.cost, FIELDS.inspection]) {
			input(id).focus();
			const fields = [...server.fields];
			fields.reverse();
			// oxlint-disable-next-line eslint/no-await-in-loop -- one after the other
			await reload({ fields });

			expect(document.activeElement).toBe(input(id));
		}
	});

	describe('leaving the task', () => {
		it.each([
			{ body: { type: 'amount', value: 1250 }, id: FIELDS.cost, typed: '12,5' },
			{ body: { type: 'date', value: '2027-02-01' }, id: FIELDS.inspection, typed: '2027-02-01' },
		])('sends $body that was typed and not left', async ({ body, id, typed }) => {
			await open();
			await type(id, typed);
			await leaveTask();

			expect(change(id).request.body).toStrictEqual(body);
		});

		it('sends that a date was emptied, also when only the control says so', async () => {
			await open();
			const field = input(FIELDS.inspection);
			field.focus();
			setDate(field, { badInput: true });
			field.dispatchEvent(new Event('input'));
			setDate(field, { badInput: false });
			await leaveTask();

			expect(change(FIELDS.inspection).request.body).toStrictEqual({ type: 'date', value: null });
		});

		it('sends what was typed when Escape closes the task', async () => {
			await open();
			const field = await type(FIELDS.cost, '12,5');
			field.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
			await turn();

			expect(TestBed.inject(Router).url).toBe(`/projekte/${EXAMPLE_PROJECT.id}`);
			expect(change(FIELDS.cost).request.body).toStrictEqual({ type: 'amount', value: 1250 });
		});

		it('tells what is refused afterwards, with the text', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			await leaveTask();
			await refuse(FIELDS.cost, 'forbidden', 403);
			await answer();

			expect(alerts()).toContain('„Dachrinne reinigen“, Kosten: nicht gespeichert.');
			expect(host.textContent).toContain(t('tasks.panel.typed', { text: '12,5' }));
		});

		it('tells that the field is gone, and a date as people read it', async () => {
			await open();
			await type(FIELDS.inspection, '2027-02-01');
			await leaveTask();
			await refuse(FIELDS.inspection, 'not_found', 404);
			await answer();

			expect(alerts()).toContain(
				t('tasks.panel.unsaved', { field: 'Letzte Prüfung', reason: t('tasks.fields.gone') }),
			);
			expect(host.textContent).toContain(t('tasks.panel.typed', { text: '01.02.2027' }));
		});

		it('sends a number that is clear in the language the person changed to', async () => {
			await open();
			await fill(FIELDS.cost, '12.5');
			await TestBed.inject(I18n).use('en');
			await leaveTask();

			expect(change(FIELDS.cost).request.body).toStrictEqual({ type: 'amount', value: 1250 });
		});

		it('tells an unclear number, which was never sent', async () => {
			await open();
			await type(FIELDS.cost, '12.5');
			await leaveTask();
			await answer();

			expect(changes()).toHaveLength(0);
			expect(alerts()).toContain('Kosten: nicht gespeichert.');
			expect(alerts()).toContain(t('tasks.fields.unclear'));
			expect(host.textContent).toContain(t('tasks.panel.typed', { text: '12.5' }));
		});

		it('tells a text that was refused before, and one whose field is gone', async () => {
			await open();
			await fill(FIELDS.reference, 'AZ 13');
			await refuse(FIELDS.reference, 'request_failed', 500);
			await answer();
			await type(FIELDS.cost, '12,5');
			await reload({ fields: withoutFields(FIELDS.cost) });
			await leaveTask();
			await answer();

			expect(host.textContent).toContain(t('tasks.panel.typed', { text: 'AZ 13' }));
			expect(host.textContent).toContain(t('tasks.panel.typed', { text: '12,5' }));
		});

		it('names the task when only the field is gone', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			await reload({ fields: withoutFields(FIELDS.cost) });
			await leaveTask();
			await answer();

			expect(alerts()).toContain('„Dachrinne reinigen“, Kosten: nicht gespeichert.');
			expect(alerts()).toContain(t('tasks.fields.gone'));
		});

		it('does not name a task that is gone too', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			await reload({ fields: withoutFields(FIELDS.cost) });
			TestBed.inject(ProjectsApi).reload();
			await turn();
			http.expectOne(TASK_URL).flush({ error: 'not_found' }, { status: 404, statusText: 'No' });
			await answer();

			expect(host.textContent).toContain(t('tasks.panel.typed', { text: '12,5' }));
			expect(alerts()).toContain('Kosten');
			expect(alerts()).not.toContain('Dachrinne reinigen');
		});

		it('never sends a half-typed year, and says nothing of it', async () => {
			await open();
			await type(FIELDS.inspection, '0002-01-08');
			await leaveTask();
			await answer();

			expect(changes()).toHaveLength(0);
			expect(alerts()).toBe('');
		});

		it('sends and tells nothing for another account', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			await fill(FIELDS.reference, '');
			await type(FIELDS.meter, '12.5');
			http.match(({ method }) => method === 'PUT');
			session.set(ADMIN_ME);
			await answer();

			expect(changes()).toHaveLength(0);
			expect(alerts()).toBe('');
		});

		it('sends and tells nothing for a task that was deleted here', async () => {
			await open();
			await fill(FIELDS.meter, '12.5');
			element('#task-delete-confirm').click();
			await turn();
			await type(FIELDS.cost, '12,5');
			http.expectOne({ method: 'DELETE', url: TASK_URL }).flush(null, NO_CONTENT);
			await turn();
			await answer();

			expect(TestBed.inject(Router).url).toBe(`/projekte/${EXAMPLE_PROJECT.id}`);
			expect(changes()).toHaveLength(0);
			expect(alerts()).toBe('');
		});

		it('blames no right when the task is still being deleted', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			element('#task-delete-confirm').click();
			await turn();
			await leaveTask();
			await answer();

			expect(changes()).toHaveLength(0);
			expect(alerts()).toBe('');
		});
	});

	describe('duplicating', () => {
		const COPY_URL = `${TASK_URL}/duplicate`;
		const copies = (): TestRequest[] => http.match(COPY_URL);

		it('saves what was typed first', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			await duplicate();

			expect(copies()).toHaveLength(0);

			await agree(FIELDS.cost, 1250);

			expect(copies()).toHaveLength(1);
		});

		it('does not copy an unclear number', async () => {
			await open();
			await fill(FIELDS.cost, '12.5');
			await duplicate();

			expect(copies()).toHaveLength(0);
			expect(dialog()).toContain(t('tasks.duplicate.unsaved', { field: 'Kosten' }));
		});

		it('does not copy while parts of a date are missing', async () => {
			await open({ fields: withFieldValue(FIELDS.inspection, null) });
			input(FIELDS.inspection).focus();
			setDate(input(FIELDS.inspection), { badInput: true });
			await duplicate();

			expect(copies()).toHaveLength(0);
			expect(dialog()).toContain(t('tasks.duplicate.unsaved', { field: 'Letzte Prüfung' }));
		});

		it.each([
			{ id: FIELDS.cost, name: 'Kosten', set: async () => type(FIELDS.cost, '12,5') },
			{ id: FIELDS.place, name: 'Ort', set: async () => choose(FIELDS.place, OPTIONS.attic) },
		])('does not copy when $name is refused on the way', async ({ id, name, set }) => {
			await open();
			await set();
			await duplicate();
			await refuse(id, 'not_found', 404);

			expect(copies()).toHaveLength(0);
			expect(dialog()).toContain(t('tasks.duplicate.unsaved', { field: name }));
		});

		it('is not stopped by a field whose load came before its refusal, once it is told', async () => {
			await open();
			await type(FIELDS.cost, '12,5');
			await duplicate();
			await reload({ fields: withoutFields(FIELDS.cost) });
			await refuse(FIELDS.cost, 'not_found', 404);

			expect(copies()).toHaveLength(0);
			expect(dialog()).toContain(t('tasks.duplicate.unsaved', { field: 'Kosten' }));

			await duplicate();

			expect(copies()).toHaveLength(1);
		});

		it('is not stopped by a choice that was taken back long ago', async () => {
			await open();
			await choose(FIELDS.place, OPTIONS.attic);
			await refuse(FIELDS.place, 'request_failed', 500);
			await answer();
			await duplicate();

			expect(copies()).toHaveLength(1);
		});
	});

	describe('the history', () => {
		const AMOUNT: AmountChange = {
			actor: ERIKA,
			after: 123_456,
			at: '2027-01-05T12:00:00.000Z',
			before: null,
			field: 'Kosten',
			id: '1',
		};

		it('is one list by time, also with equal ids', async () => {
			await open({
				amountHistory: [
					AMOUNT,
					// The same moment as "4" of the other list, written another way.
					{ ...AMOUNT, after: null, at: '2027-01-07T10:00:00Z', before: 123_456, id: '2' },
					{ ...AMOUNT, after: -500, at: '2027-01-08T10:00:00.000Z', field: null, id: '3' },
				],
			});

			expect(entriesOf(host)).toStrictEqual([
				'04.01.2027: Erika Beispiel hat die Aufgabe angelegt.',
				'05.01.2027: Erika Beispiel hat die Fälligkeit auf den 15.01.2027 gesetzt.',
				'05.01.2027: Erika Beispiel hat das Feld Kosten von leer auf 1.234,56 € geändert.',
				'06.01.2027: Erika Beispiel hat die Aufgabe in den Abschnitt Zu erledigen verschoben.',
				'07.01.2027: Gelöschte Person hat die Fälligkeit entfernt.',
				'07.01.2027: Erika Beispiel hat das Feld Kosten von 1.234,56 € auf leer geändert.',
				'08.01.2027: Erika Beispiel hat ein gelöschtes Feld von leer auf -5,00 € geändert.',
			]);
		});
	});

	it('shows the fields between the standard fields and the description', async () => {
		await open();
		const blocks = '.panel-fields, app-task-fields, .panel-description';

		expect([...host.querySelectorAll(blocks)].map((block) => block.localName)).toStrictEqual([
			'div',
			'app-task-fields',
			'div',
		]);
	});

	it('shows nothing in a project without fields', async () => {
		const none: TaskField[] = [];
		await open({ fields: none });

		expect(element('app-task-fields').children).toHaveLength(0);
	});
});
