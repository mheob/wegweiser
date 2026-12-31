/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types and the shared types are mutable */
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MAX_CONTACTS, type Provider, type ProviderInput } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { ProviderDialogComponent } from '#/providers/provider-dialog';
import { EXAMPLE_PROVIDER, EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	if (!this.open) return;
	this.open = false;
	this.dispatchEvent(new Event('close'));
}

const MUELLER = EXAMPLE_PROVIDER;
const FORM = '#provider-form';
const ASK = '[aria-labelledby="confirm-title"]';

describe(ProviderDialogComponent, () => {
	let fixture: ComponentFixture<ProviderDialogComponent>;
	let host: HTMLElement;
	let sent: ProviderInput[];
	let dismissed: number;
	let wanted: number;

	beforeEach(() => {
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
		TestBed.configureTestingModule({ providers: [provideRouter([])] });
		sent = [];
		dismissed = 0;
		wanted = 0;
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	async function render(provider: Provider | null = null): Promise<void> {
		fixture = TestBed.createComponent(ProviderDialogComponent);
		fixture.componentRef.setInput('provider', provider);
		fixture.componentRef.setInput('known', EXAMPLE_PROVIDERS);
		const { componentInstance } = fixture;
		componentInstance.submitted.subscribe((input) => {
			sent.push(input);
		});
		componentInstance.dismissed.subscribe(() => {
			dismissed += 1;
		});
		componentInstance.latestWanted.subscribe(() => {
			wanted += 1;
		});
		const root: unknown = fixture.nativeElement;
		assert(root instanceof HTMLElement);
		host = root;
		document.body.append(host);
		await fixture.whenStable();
	}

	async function set(name: string, value: unknown): Promise<void> {
		fixture.componentRef.setInput(name, value);
		await fixture.whenStable();
	}

	function element(selector: string): HTMLElement {
		const match = host.querySelector<HTMLElement>(selector);
		assert(match, selector);
		return match;
	}

	function field(selector: string): HTMLInputElement | HTMLTextAreaElement {
		const match = element(selector);
		assert(match instanceof HTMLInputElement || match instanceof HTMLTextAreaElement);
		return match;
	}

	async function type(selector: string, value: string): Promise<void> {
		field(selector).value = value;
		field(selector).dispatchEvent(new Event('input'));
		await fixture.whenStable();
	}

	async function click(selector: string): Promise<void> {
		element(selector).click();
		await fixture.whenStable();
	}

	/**
	 * @param selector - Where the key is pressed.
	 * @param key - The key.
	 * @returns Whether the browser may do what the key does by itself.
	 */
	async function press(selector: string, key: string): Promise<boolean> {
		const allowed = element(selector).dispatchEvent(
			new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }),
		);
		await fixture.whenStable();
		return allowed;
	}

	async function save(): Promise<void> {
		element('form').dispatchEvent(new Event('submit', { cancelable: true }));
		await fixture.whenStable();
	}

	const asks = (): boolean => host.querySelector(ASK) !== null;
	const chips = (): string[] =>
		[...host.querySelectorAll('.trades__name')].map((chip) => chip.textContent.trim());
	const isOpen = (): boolean => host.querySelector<HTMLDialogElement>(FORM)?.open ?? false;

	it('shows the values of a provider and sends them back whole', async () => {
		await render(MUELLER);

		expect(field('#provider-company').value).toBe('Müller Wärme GmbH');
		expect(field('#provider-address').value).toBe('Musterweg 3\n12345 Musterstadt');
		expect(chips()).toStrictEqual(['Heizung', 'Ölfeuerung']);

		await type('#provider-company', ' Müller Wärme KG ');
		await save();

		const { address, contacts, email, note, phone, trades } = MUELLER;

		expect(sent).toStrictEqual([
			{ address, company: 'Müller Wärme KG', contacts, email, note, phone, trades },
		]);
	});

	it('shows the errors at their fields and focuses the first', async () => {
		await render();
		await type('#provider-email', 'info@');
		await save();

		expect(sent).toStrictEqual([]);
		expect(element('#provider-company-error').textContent).toContain('Bitte eine Firma eingeben.');
		expect(element('#provider-email-error').textContent).toContain(
			'Bitte eine gültige E-Mail-Adresse eingeben.',
		);
		expect(document.activeElement?.id).toBe('provider-company');
		expect(field('#provider-email').value).toBe('info@');
	});

	it('takes an error away as soon as the field is right, and shows no new one', async () => {
		await render();
		await save();
		await type('#provider-company', 'Beispiel');
		await type('#provider-email', 'info@');

		expect(host.querySelector('.wg-error')).toBeNull();
	});

	it('adds a trade with Enter without sending, with a comma and with the button', async () => {
		await render();
		await type('#provider-trades', 'HEIZUNG');

		await expect(press('#provider-trades', 'Enter')).resolves.toBe(false);

		await type('#provider-trades', 'Dach,');
		await type('#provider-trades', 'Aufzug');
		await click('#provider-trades-add');

		expect(chips()).toStrictEqual(['Heizung', 'Dach', 'Aufzug']);
		expect(field('#provider-trades').value).toBe('');
		expect(sent).toStrictEqual([]);
	});

	it('counts the text left in the trade field when it saves', async () => {
		await render();
		await type('#provider-company', 'Beispiel');
		await type('#provider-trades', 'Aufzug');
		await save();

		expect(sent.map(({ trades }) => trades)).toStrictEqual([['Aufzug']]);
	});

	it('lets a person correct a trade that only this provider has', async () => {
		await render(MUELLER);
		await click('.trades__remove');
		await type('#provider-trades', 'HEIZUNG');
		await press('#provider-trades', 'Enter');

		expect(chips()).toStrictEqual(['Ölfeuerung', 'HEIZUNG']);
	});

	it('lets a person respell a trade it has, though another provider shares it', async () => {
		await render(MUELLER);
		await set('known', [MUELLER, { ...MUELLER, company: 'Zweite GmbH', id: 'other' }]);
		await click('.trades__remove');
		await type('#provider-trades', 'HEIZUNG');
		await press('#provider-trades', 'Enter');

		expect(chips()).toStrictEqual(['Ölfeuerung', 'HEIZUNG']);

		await save();

		expect(sent.map(({ trades }) => trades)).toStrictEqual([['Ölfeuerung', 'HEIZUNG']]);
	});

	it('gives a trade the provider did not have the spelling in use', async () => {
		await render(MUELLER);
		await type('#provider-trades', 'DACH');
		await press('#provider-trades', 'Enter');

		expect(chips()).toContain('Dach');
	});

	it('points out another provider of the same name, not the one it edits', async () => {
		await render(MUELLER);

		expect(host.textContent).not.toContain('Diese Firma gibt es schon');

		await type('#provider-company', ' grünwerk GARTENBAU ');
		const link = element('#provider-company-known a');

		expect(element('#provider-company-known').textContent).toContain('Diese Firma gibt es schon.');
		expect(link.getAttribute('href')).toBe('/dienstleister/11111111-0000-4000-8000-000000000002');
		expect(link.getAttribute('target')).toBe('_blank');

		await type('#provider-company', 'Straßenglanz Reinigung');

		expect(element('#provider-company-known').textContent).toContain('archiviert');
	});

	it('adds and removes contacts and moves the focus along', async () => {
		await render(MUELLER);
		await click('#provider-contact-add');
		const names = [...host.querySelectorAll<HTMLInputElement>('.contact input[id$="-name"]')];

		expect(names).toHaveLength(2);
		expect(document.activeElement).toBe(names[1]);

		await click('.contact__remove');

		expect(document.activeElement).toBe(names[1]);

		await click('.contact__remove');

		expect(document.activeElement?.id).toBe('provider-contact-add');
	});

	it('offers no contact beyond the limit', async () => {
		await render({
			...MUELLER,
			contacts: Array.from({ length: MAX_CONTACTS - 1 }, () => MUELLER.contacts).flat(),
		});
		await click('#provider-contact-add');

		expect(host.querySelector('#provider-contact-add')).toBeNull();
		expect(host.textContent).toContain('Mehr als 30 Kontakte sind nicht möglich.');
	});

	it('closes an unchanged form at once', async () => {
		await render(MUELLER);
		await click('#provider-cancel');

		expect(asks()).toBe(false);
		expect(dismissed).toBe(1);
	});

	it.each([
		{ leave: async () => click('#provider-cancel'), way: 'the button' },
		{ leave: async () => press('#provider-company', 'Escape'), way: 'Escape' },
		{
			// The back gesture of a phone sends no key.
			leave: async () => {
				element(FORM).dispatchEvent(new Event('cancel', { cancelable: true }));
				await fixture.whenStable();
			},
			way: 'a close request',
		},
		{
			// Chrome closes a dialog by itself when a person asks twice in a row.
			leave: async () => {
				host.querySelector<HTMLDialogElement>(FORM)?.close();
				await fixture.whenStable();
			},
			way: 'a close nobody could stop',
		},
	])('asks before $way loses what was typed', async ({ leave }) => {
		await render(MUELLER);
		await type('#provider-note', 'Neu');
		await leave();

		expect([asks(), isOpen(), dismissed]).toStrictEqual([true, true, 0]);

		await click(`${ASK} .wg-btn--secondary`);

		expect([asks(), isOpen(), dismissed]).toStrictEqual([false, true, 0]);
		expect(field('#provider-note').value).toBe('Neu');

		await leave();
		await click('#confirm-action');

		expect([asks(), isOpen(), dismissed]).toStrictEqual([false, false, 1]);
	});

	it('neither closes nor sends while it saves', async () => {
		await render(MUELLER);
		await set('busy', true);
		await save();
		await click('#provider-cancel');
		await press('#provider-company', 'Escape');

		expect(isOpen()).toBe(true);
		expect(sent).toStrictEqual([]);
		expect(dismissed).toBe(0);
	});

	it('takes nothing new while it saves, and keeps the focus', async () => {
		await render(MUELLER);
		await type('#provider-trades', 'Aufzug');
		field('#provider-trades').focus();
		await set('busy', true);
		const fields = [...host.querySelectorAll<HTMLInputElement>('input, textarea')];

		expect(fields.filter(({ readOnly }) => !readOnly)).toStrictEqual([]);
		expect(document.activeElement?.id).toBe('provider-trades');
		// Neither a new trade nor a sent form.
		await expect(press('#provider-trades', 'Enter')).resolves.toBe(false);

		await type('#provider-trades', 'Aufzug,');
		await click('#provider-trades-add');
		await click('.trades__remove');
		await click('.contact__remove');
		await click('#provider-contact-add');

		expect(chips()).toStrictEqual(['Heizung', 'Ölfeuerung']);
		expect(host.querySelectorAll('.contact')).toHaveLength(1);
	});

	it.each([
		{ init: { isComposing: true }, name: 'during the composition' },
		{ init: { keyCode: 229 }, name: 'right after it, as Safari sends it' },
	])('leaves the keys of an input method alone $name', async ({ init }) => {
		await render(MUELLER);
		await type('#provider-trades', 'Aufzug');
		for (const key of ['Enter', 'Escape']) {
			element('#provider-trades').dispatchEvent(
				new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...init }),
			);
		}
		await fixture.whenStable();

		expect(chips()).toStrictEqual(['Heizung', 'Ölfeuerung']);
		expect(asks()).toBe(false);
	});

	it('adds a trade with a comma only once its composition is done', async () => {
		await render();
		const trades = field('#provider-trades');
		trades.value = 'Aufzug,';
		trades.dispatchEvent(new InputEvent('input', { isComposing: true }));
		await fixture.whenStable();

		expect(chips()).toStrictEqual([]);
		expect(trades.value).toBe('Aufzug,');

		trades.dispatchEvent(new CompositionEvent('compositionend'));
		await fixture.whenStable();

		expect(chips()).toStrictEqual(['Aufzug']);
		expect(trades.value).toBe('');
	});

	it('never takes a reloaded provider into the fields by itself', async () => {
		await render(MUELLER);
		await type('#provider-note', 'Neu');
		await set('provider', { ...MUELLER, company: 'Fremd', note: 'Fremd', revision: 2 });

		expect(field('#provider-company').value).toBe('Müller Wärme GmbH');
		expect(field('#provider-note').value).toBe('Neu');
	});

	it.each([
		{ problem: 'forbidden', text: 'Du darfst Dienstleister nicht mehr ändern.' },
		{ problem: 'not_found', text: 'Diesen Dienstleister gibt es nicht mehr.' },
		{ problem: 'invalid_request', text: 'Bitte prüfe deine Eingaben.' },
		{ problem: 'request_failed', text: 'Das hat nicht geklappt. Bitte noch einmal versuchen.' },
	])('keeps every value and explains a refusal with $problem', async ({ problem, text }) => {
		await render(MUELLER);
		await type('#provider-note', 'Neu');
		await set('problem', problem);

		expect(element('[role="alert"]').textContent).toContain(text);
		expect(field('#provider-note').value).toBe('Neu');
		expect(host.querySelector('#provider-latest')).toBeNull();
	});

	it('asks before the state of the other person replaces typed values', async () => {
		await render(MUELLER);
		await type('#provider-note', 'Neu');
		await set('problem', 'provider_changed');
		await click('#provider-latest');
		await click(`${ASK} .wg-btn--secondary`);

		expect(wanted).toBe(0);

		await click('#provider-latest');
		await click('#confirm-action');

		expect(wanted).toBe(1);

		// The load failed: the values and the offer stay.
		await set('problem', 'request_failed');

		expect(host.querySelector('#provider-latest')).not.toBeNull();
		expect(field('#provider-note').value).toBe('Neu');
	});

	it('takes the state of the other person into the fields after a yes', async () => {
		await render(MUELLER);
		await type('#provider-note', 'Neu');
		await set('problem', 'provider_changed');
		await click('#provider-latest');
		await click('#confirm-action');
		await set('problem', null);
		await set('provider', { ...MUELLER, note: 'Fremd', revision: 2 });

		expect(field('#provider-note').value).toBe('Fremd');
		expect(document.activeElement?.id).toBe('provider-company');
		expect(host.textContent).toContain('Der aktuelle Stand ist geladen.');

		// That state is the new start: nothing is lost by closing.
		await click('#provider-cancel');

		expect([asks(), dismissed]).toStrictEqual([false, 1]);
	});

	it('loads the state of the other person at once when nothing was typed', async () => {
		await render(MUELLER);
		await set('problem', 'provider_changed');
		await click('#provider-latest');

		expect(asks()).toBe(false);
		expect(wanted).toBe(1);
	});
});
