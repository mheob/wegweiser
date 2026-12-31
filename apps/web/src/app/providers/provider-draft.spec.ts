import {
	MAX_CONTACT_TEXT,
	MAX_NOTE,
	MAX_TRADE,
	MAX_TRADES,
	type ProviderInput,
} from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import {
	addTrades,
	blankContact,
	checkDraft,
	draftOf,
	isChanged,
	type ProviderDraft,
} from '#/providers/provider-draft';
import { EXAMPLE_PROVIDER } from '#/providers/testing/example-providers';

const draft = (changes: Partial<ProviderDraft> = {}): ProviderDraft => ({
	...draftOf(null),
	company: 'Beispiel Sanitär',
	...changes,
});

/**
 * @param checked - A draft.
 * @returns The fields with a problem and its text, or nothing.
 */
const problems = (checked: ProviderDraft): unknown => checkDraft(checked).problems;

describe(addTrades, () => {
	it.each([
		{ name: 'adds what was typed, trimmed', result: ['Dach', 'Sanitär'], typed: '  Sanitär ' },
		{
			name: 'splits at commas',
			result: ['Dach', 'Heizung', 'Lüftung'],
			typed: 'Heizung,, Lüftung,',
		},
		{ name: 'takes the spelling in use', result: ['Dach', 'Heizung'], typed: 'HEIZUNG' },
		{ name: 'adds nothing twice', result: ['Dach'], typed: 'DACH' },
		{ name: 'ignores an empty text', result: ['Dach'], typed: '   ' },
	])('$name', ({ result, typed }) => {
		expect(addTrades(['Dach'], typed, ['Heizung'])).toStrictEqual({ rest: [], trades: result });
	});

	it('knows an umlaut in its other Unicode form', () => {
		expect(addTrades(['Lüftung'], 'Lüftung'.normalize('NFD'), []).trades).toStrictEqual([
			'Lüftung',
		]);
	});

	it('hands back a trade that is too long', () => {
		const long = 'x'.repeat(MAX_TRADE + 1);

		expect(addTrades([], `Dach, ${long}`, [])).toStrictEqual({ rest: [long], trades: ['Dach'] });
	});
});

describe(isChanged, () => {
	it('sees no change in a fresh copy, nor in an empty contact', () => {
		const base = draftOf(EXAMPLE_PROVIDER);

		expect(isChanged(draftOf(EXAMPLE_PROVIDER), base)).toBe(false);
		expect(isChanged({ ...base, contacts: [...base.contacts, blankContact()] }, base)).toBe(false);
	});

	it.each([
		{ change: { company: 'Anders' }, name: 'the company' },
		{ change: { note: '' }, name: 'the note' },
		{ change: { trade: 'Aufzug' }, name: 'the text in the trade field' },
		{ change: { trades: ['Heizung'] }, name: 'the trades' },
		{ change: { contacts: [] }, name: 'the contacts' },
		{
			change: { contacts: [{ ...blankContact(), phone: '0800' }] },
			name: 'one detail of a contact',
		},
	])('sees a change of $name', ({ change }) => {
		const base = draftOf(EXAMPLE_PROVIDER);

		expect(isChanged({ ...base, ...change }, base)).toBe(true);
	});
});

describe(checkDraft, () => {
	it('gives back a provider as it was loaded', () => {
		const { address, company, contacts, email, note, phone, trades } = EXAMPLE_PROVIDER;

		expect(checkDraft(draftOf(EXAMPLE_PROVIDER))).toStrictEqual({
			input: { address, company, contacts, email, note, phone, trades },
			problems: new Map(),
		});
	});

	it('trims, keeps line breaks and turns empty texts into null', () => {
		const input: ProviderInput | null = checkDraft(
			draft({
				address: ' Musterweg 3\n12345 Musterstadt ',
				company: '  Müller & Söhne ',
				email: ' info@example.org ',
				note: '   ',
				phone: ' 0800 / 555-01 01 ',
			}),
		).input;

		expect(input).toStrictEqual({
			address: 'Musterweg 3\n12345 Musterstadt',
			company: 'Müller & Söhne',
			contacts: [],
			email: 'info@example.org',
			note: null,
			phone: '+49 800 5550101',
			trades: [],
		});
	});

	it('names each field with a problem once', () => {
		const contact = { ...blankContact(), email: 'info@example', phone: '0800' };

		expect(problems(draft({ company: ' ', contacts: [contact], email: 'info@' }))).toStrictEqual(
			new Map([
				['company', { key: 'providers.form.companyError' }],
				['email', { key: 'providers.form.emailError' }],
				[`contact-${contact.key}-name`, { key: 'providers.form.contactNameError' }],
				[`contact-${contact.key}-email`, { key: 'providers.form.emailError' }],
			]),
		);
	});

	it('says how long a text may be', () => {
		const note = 'x'.repeat(MAX_NOTE + 1);
		const contact = { ...blankContact(), name: 'x'.repeat(MAX_CONTACT_TEXT + 1) };

		expect(problems(draft({ contacts: [contact], note }))).toStrictEqual(
			new Map([
				['note', { key: 'providers.form.tooLong', params: { max: String(MAX_NOTE) } }],
				[
					`contact-${contact.key}-name`,
					{ key: 'providers.form.tooLong', params: { max: String(MAX_CONTACT_TEXT) } },
				],
			]),
		);
	});

	it('refuses too many trades and one that is too long', () => {
		const many = Array.from({ length: MAX_TRADES + 1 }, (_, at) => `Gewerk ${at}`);

		expect(problems(draft({ trades: many }))).toStrictEqual(
			new Map([
				['trades', { key: 'providers.form.tradesMany', params: { max: String(MAX_TRADES) } }],
			]),
		);

		const long = 'x'.repeat(MAX_TRADE + 1);

		expect(problems(draft({ trades: [long] }))).toStrictEqual(
			new Map([['trades', { key: 'providers.form.tooLong', params: { max: String(MAX_TRADE) } }]]),
		);
	});

	it('names a character that cannot be stored', () => {
		expect(problems(draft({ company: 'Beispiel\u2028GmbH' }))).toStrictEqual(
			new Map([['company', { key: 'providers.form.characterError' }]]),
		);
	});

	it.each(['auf Anfrage', '110', '0800\u2028555'])(
		'names the phone number %j as one without an international form',
		(phone) => {
			expect(problems(draft({ phone }))).toStrictEqual(
				new Map([['phone', { key: 'providers.form.phoneError' }]]),
			);
		},
	);
});
